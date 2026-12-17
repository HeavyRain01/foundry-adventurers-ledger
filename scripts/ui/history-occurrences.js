import { groupedHistory } from "./history-grouping.js";
import { massRecipients } from "../invoices/mass-reminder-core.js";
import { addReportedAmount } from "../core/amount.js";
import { cardRecipients } from "./card-recipients.js";
import { historyEntries } from "../invoices/history-entries-core.js";
import { orderHistory } from "../invoices/history-order-core.js";
import { deliveryList } from "./history-delivery.js";
import { chargeProgress } from "../invoices/contribution-core.js";
import { rewardLines } from "../invoices/reward-core.js";
import { tenderKey } from "../invoices/tender-core.js";
import { translate } from "./dialogs.js";
import { historyRange } from "./history-dates.js";
import { historyCard, historyDetail, historyLookups, termReference } from "./history-record.js";

function addTerm(snapshot, lookup) {
  return (map, line, amount) => {
    if (!amount) return;
    const key = JSON.stringify([
      line.sourceId,
      tenderKey(line),
      line.unit,
      line.match?.type === "owned" && snapshot.actorId,
    ]);
    const entry = map.get(key) ?? {
      ...termReference(line, game.actors.get(snapshot.actorId), lookup),
      amount: 0n,
    };
    entry.amount = addReportedAmount(entry.amount, amount);
    map.set(key, entry);
  };
}

function totalLines(invoices, lookup) {
  const maps = { price: new Map(), paid: new Map(), remaining: new Map(), rewards: new Map() };
  for (const invoice of invoices) {
    const { snapshot } = invoice;
    const add = addTerm(snapshot, lookup);
    for (const { line, paid, remaining } of chargeProgress(invoice)) {
      add(maps.price, line, line.amount);
      add(maps.paid, line, paid);
      if (invoice.status !== "denied") add(maps.remaining, line, remaining);
    }
    for (const line of rewardLines(snapshot)) add(maps.rewards, line, line.amount);
  }
  return Object.fromEntries(
    Object.entries(maps).map(([key, map]) => [
      key,
      [...map.values()].map((row) => ({
        ...row,
        label: translate("PriceLine", { amount: String(row.amount), label: row.label }),
      })),
    ]),
  );
}

function card(entry, lookup) {
  const { invoices, record, type, id: entryId } = entry;
  const first = invoices[0] ?? { snapshot: record.quote, status: "pending" };
  const base = historyCard(first, lookup);
  const label = type !== "regular" && translate("HistoryType" + type);
  if (type === "regular" || type === "recurring") return { ...base, typeLabel: label };
  const statuses = new Set(invoices.map((row) => row.status));
  const count = invoices.length;
  return {
    ...base,
    id: entryId,
    overview: true,
    ...cardRecipients(
      invoices.map((invoice) => invoice.snapshot),
      entry.unsent,
    ),
    partialDelivery: entry.unsent.length > 0,
    typeLabel: label,
    title: record?.name || first.snapshot.series?.name || base.title,
    status: !count ? null : statuses.size === 1 ? base.status : translate("HistoryMixedStatus"),
    badge: statuses.size === 1 ? base.badge : "",
    context: translate("GroupDelivery", { count, total: count + entry.unsent.length }),
    ...totalLines(invoices, lookup),
  };
}

function field(key, contents) {
  return {
    label: translate(key),
    values: Array.isArray(contents) ? contents : [{ label: contents }],
  };
}
function balanceSection(display) {
  return {
    heading: translate("HistoryTerms"),
    fields: [
      {
        ...field("HistoryIssuedPrice", display.price),
        termSide: "price",
      },
      field("ConfirmedChargeLabel", display.paid),
      field("HistoryOutstanding", display.remaining),
      ...(display.rewards.length
        ? [{ ...field("Rewards", display.rewards), termSide: "rewards" }]
        : []),
    ],
  };
}

function overviewSections(entry, display) {
  const { invoices } = entry;
  const summary = {
    heading: translate("HistoryBatchOverview"),
    fields: [
      field("HistoryDeliveryLabel", display.context),
      field("GroupIssuedRows", String(invoices.length)),
    ],
  };
  return { sections: [summary, balanceSection(display)] };
}

function overview(entry, entries, lookup, state) {
  const display = card(entry, lookup);
  const snapshot = entry.invoices[0]?.snapshot;
  const series = snapshot?.series;
  const schedule = series ?? (entry.record?.kind === "series" && entry.record);
  return {
    ...display,
    ...overviewSections(entry, display),
    isGM: game.user.isGM,
    canRemindGroup:
      game.user.isGM && massRecipients(entries.find((row) => row.id === entry.id)).length > 0,
    seriesRef: game.user.isGM &&
      schedule &&
      game.journal.has(schedule.id) && {
        label: schedule.name,
        version: series?.revision,
        link: "series:" + schedule.id,
      },
    delivery: deliveryList(entry, entries, state),
  };
}

function individualRecord(state, invoice, all, lookup) {
  const owner = all.find((row) => row.invoices.some((child) => child.id === invoice.id));
  return {
    record: {
      ...historyDetail(invoice, state.canRespond, lookup),
      parent: owner &&
        owner.id !== invoice.id &&
        owner.type !== "regular" && { id: owner.id, name: card(owner, lookup).title },
      deliveryType: owner && owner.type !== "regular" && translate("HistoryType" + owner.type),
      ...(owner?.record?.next && {
        nextLabel: translate("InvoiceNext"),
        nextTime: owner.record.next,
      }),
    },
  };
}

export function historyPage(state, entryId) {
  const lookup = historyLookups(state.actions);
  const range = historyRange(state);
  const fields = Object.fromEntries(
    Array.from(
      state.filters.querySelectorAll("select:not([name=range],[name=clock],[name=groupBy])"),
      (select) => [select.name, select.value],
    ),
  );
  const entries = historyEntries(state.invoices, fields, state.records, game.user.isGM, range);
  const grid = () => historyGrid(entries, state.filters, lookup, fields, range);
  if (!entryId) return grid();
  const all = historyEntries(state.invoices, {}, state.records, game.user.isGM);
  const entry = entries.find((row) => row.id === entryId) ?? all.find((row) => row.id === entryId);
  const invoice = state.invoices.find((row) => row.id === entryId);
  if (invoice) return individualRecord(state, invoice, all, lookup);
  if (entry) return { overview: overview(entry, all, lookup, state) };
  return grid();
}

function historyGrid(entries, filters, lookup, fields, range) {
  const clock = filters.querySelector("[name=clock]").value;
  const unit = filters.querySelector("[name=groupBy]")?.value ?? "none";
  const oldestFirst = filters.querySelector("[data-history-order]")?.value === "oldest";
  const { shown, excluded } = orderHistory(entries, clock, oldestFirst);
  const missing = translate("HistoryDateMissing");
  const display = ({ entry, dates }) => ({
    ...card(entry, lookup),
    modifiedPrice:
      game.user.isGM &&
      entry.invoices.some((invoice) => invoice.snapshot.catalog?.changedTerms?.price),
    gameDate: dates.display || missing,
    realDate: Number.isFinite(dates.real)
      ? new Date(dates.real).toLocaleString(game.i18n.lang)
      : missing,
  });
  return {
    total: shown.length,
    groups: groupedHistory(shown, clock, unit, display, oldestFirst),
    filtered: Object.values(fields).some(Boolean) || Boolean(range),
    excluded: clock === "game" ? excluded : undefined,
  };
}

export function historyBreadcrumb(detail) {
  return {
    collection: translate(game.user.isGM ? "ManagerHistory" : "MyHistory"),
    current: detail?.title,
    ancestors: detail?.parent ? [detail.parent] : [],
  };
}
