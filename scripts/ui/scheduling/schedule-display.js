import { SCHEDULE_MODE, INTERVAL } from "../../domains/scheduling/schedule-options-core.js";
import { applyIssuedVersions } from "../individual/issued-revisions.js";
import { cardRecipients } from "../compose/recipients/card-recipients.js";
import { historyOccurrences } from "../../domains/reporting/history/history-groups-core.js";
import { createdEvent } from "../../domains/reporting/history/history-entries-core.js";
import { groupQuotes } from "../../domains/transactions/issuance/issuance-core.js";
import { recipientRow } from "../history/history-delivery.js";
import { documentEntity } from "../history/history-references.js";
import { historyCard } from "../history/history-record.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

const COMPACT_RECIPIENT_LIMIT = 2;

function cadence(record) {
  if (!record.timer)
    return record.days === 1
      ? translate("Scheduledaily")
      : translate("InvoiceRepeat", { days: record.days });
  if (record.timer.preset === SCHEDULE_MODE.ONCE) return translate("ScheduleOnce");
  if (record.timer.rule.kind === INTERVAL)
    return translate("InvoiceRepeat", { days: record.timer.rule.days });

  return translate("Schedule" + record.timer.preset);
}

function nextSummary(stopped, date, next) {
  if (stopped) return translate("ScheduleNoNext");

  return date ? translate("ScheduleNextDate", { date }) : next;
}

function scheduleState(record, calendar, date) {
  const timer = record.timer,
    completed = timer?.due === null,
    waiting = timer && timer.key !== calendar?.key;
  const state = record.cancelled
    ? "ScheduleCancelled"
    : completed
      ? "ScheduleCompleted"
      : waiting
        ? "ScheduleWaiting"
        : null;
  const next = state
    ? translate(state)
    : (date ?? translate(record.trigger ? "CalendarLinked" : "ScheduleManualIssue"));

  return {
    id: record.id,
    name: record.name,
    type: translate(
      timer?.preset === SCHEDULE_MODE.ONCE ? "HistoryTypescheduled" : "HistoryTyperecurring",
    ),
    cadence: cadence(record),
    next,
    nextSummary: nextSummary(completed || record.cancelled, date, next),
    active: !completed && !record.cancelled,
  };
}

export function scheduleCard(record, lookup, calendar) {
  const card = historyCard({ snapshot: record.quote, status: "pending" }, lookup);
  const state = scheduleState(record, calendar, lookup.dueDate(record).next);
  const recipients = groupQuotes(record);

  return {
    ...card,
    ...state,
    title: record.name,
    scheduleCard: true,
    ...cardRecipients(recipients),
    statusId: null,
    badge: "",
    status: state.active ? state.cadence : state.next,
  };
}

export function scheduleDetail(record, invoices, lookup, calendar, source) {
  const card = scheduleCard(record, lookup, calendar);

  if (game.user.isGM) applyIssuedVersions(card, lookup);

  const history = invoices.filter((row) => row.snapshot.series?.id === record.id);
  const groups = installmentGroups(history);
  const count = Math.max(record.issuedCount ?? 0, groups.length);

  return {
    ...card,
    ...issuanceInfo(record, card, calendar, source),
    terms: plannedTerms(card),
    related: {
      heading: translate("RelatedRecords"),
      fields: card.relatedRecords?.map((entity) => ({ label: entity.caption, values: [entity] })),
    },
    revisions: record.revisions,
    oneOff: record.timer?.preset === SCHEDULE_MODE.ONCE,
    deliveryType: card.type,
    description: record.quote.description,
    descriptionFormat: record.quote.descriptionFormat,
    groups,
    compact:
      groupQuotes(record).length <= COMPACT_RECIPIENT_LIMIT &&
      groups.every((group) => group.rows.length <= COMPACT_RECIPIENT_LIMIT),
    issued: record.timer?.installments
      ? translate("ScheduleIssuedOf", { count, total: record.timer.installments })
      : count,
    last: record.lastIssued || groups[0]?.date,
    rows: recipientRows(record, card.price),
  };
}

function recipientRows(record, amounts) {
  return groupQuotes(record).map((pair) => ({
    title: pair.actorName,
    subtitle: pair.recipientName,
    actor: documentEntity(game.actors.get(pair.actorId), pair.actorName),
    user: documentEntity(game.users.get(pair.recipientId), pair.recipientName),
    initial: pair.actorName?.slice(0, 1),
    amounts,
    portrait: game.actors.get(pair.actorId)?.img,
  }));
}

export function scheduleFields(record) {
  const quote = record.quote ?? record.quotes?.[0] ?? {};
  const catalog = quote.catalog;

  return {
    name: record.name,
    recipients: groupQuotes(record)
      .map((pair) => [pair.actorName, pair.recipientName].filter(Boolean).join(" / "))
      .join(", "),
    cadence: record.cancelled ? translate("ScheduleCancelled") : cadence(record),
    next: record.timer?.label,
    installments: record.timer?.installments,
    description: quote.description,
    descriptionFormat: quote.descriptionFormat,
    price: quote.lines ?? [],
    rewards: quote.rewards ?? [],
    inputs: catalog?.inputs,
    image: quote.image,
    list: record.source?.listReference?.name,
    service: catalog?.service?.name,
    place: catalog?.place?.name,
    variant: catalog?.variant?.name,
    category: quote.category?.name ?? catalog?.categories?.[0]?.name,
  };
}

function plannedTerms(card) {
  return {
    heading: translate("HistoryTerms"),
    changedTerms: card.changedTerms,
    fields: [
      { label: translate("SchedulePricePerIssue"), values: card.price, termSide: "price" },
      { label: translate("Rewards"), values: card.rewards, termSide: "rewards" },
    ],
  };
}

function installmentGroups(history) {
  return historyOccurrences(history).map((bucket) => {
    const [invoice] = bucket;
    const series = invoice.snapshot.series;
    const event = createdEvent(invoice);
    const date =
      series.schedule?.issued ||
      event?.gameTime?.display ||
      series.schedule?.occurrenceTime ||
      (Number.isFinite(event?.timestamp) &&
        new Date(event.timestamp).toLocaleString(game.i18n.lang)) ||
      translate("HistoryDateMissing");

    return {
      key: series.occurrence || invoice.id,
      version: series.revision && translate("ScheduleVersion", { number: series.revision }),
      date,
      count:
        bucket.length === 1
          ? translate("ScheduleSingleTransaction")
          : translate("ScheduleTransactionCount", { count: bucket.length }),
      rows: bucket.map(recipientRow),
    };
  });
}

function issuanceInfo(record, card, calendar, source) {
  return {
    source: source.label ?? translate("GroupManual"),
    calendarName:
      record.timer && record.timer.key === calendar?.key ? calendar.label : source.calendarId,
    retry:
      record.notices?.length ||
      record.calendarPending ||
      (source.tracked && card.active && !record.trigger) ||
      (!card.active && record.trigger),
  };
}

export function confirmationRows(context, effect) {
  const price = context.price.map((term) => term.label).join(", ") || "—";

  return [
    {
      name: translate("ScheduleRecipients"),
      value: context.rows.map((row) => row.title + " · " + row.subtitle).join(", "),
    },
    { name: translate("CatalogPrice"), value: price },
    { name: translate("TransactionSchedule"), value: translate(effect) },
  ];
}
