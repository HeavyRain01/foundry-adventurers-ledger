import { sharedHistoryCard } from "./shared-history-card.js";
import { sharedHistoryDetail } from "./shared-history-detail.js";
import { sharedCard } from "./shared-cards.js";
import { totalLines } from "./history-totals.js";
import { groupedHistory } from "./history-grouping.js";
import { massRecipients } from "../invoices/mass-reminder-core.js";

import { cardRecipients } from "./card-recipients.js";
import { historyParticipants } from "../invoices/history-core.js";
import { historyEntries } from "../invoices/history-entries-core.js";
import { orderHistory } from "../invoices/history-order-core.js";
import { deliveryList } from "./history-delivery.js";

import { translate } from "./dialogs.js";
import { historyRange } from "./history-dates.js";
import { historyCard, historyDetail, historyLookups } from "./history-record.js";

function sharedGridCard(invoice, base, lookup) {
  if (["paid", "review", "verified", "settling"].includes(invoice.shared.status))
    return sharedHistoryCard(invoice, base, lookup);

  return {
    ...pendingCard(invoice, base),
    ...cardRecipients(historyParticipants(invoice), [], true),
  };
}

function pendingCard(invoice, base) {
  const card = sharedCard(invoice.shared, base);
  const { next, summary, progress } = card.shared;
  const active = invoice.shared.status === "pending";
  const cells = ["price", "rewards"].flatMap((side) => {
    const entries = base[side];
    const heading = translate(side === "price" ? "CatalogPrice" : "Rewards");

    return entries.length ? [{ side, heading, entries }] : [];
  });

  return {
    ...card,
    sharedReport: { summary, cells, exchange: true, next: active && next, progress },
  };
}

function card(entry, lookup) {
  const { invoices, record, type, id: entryId } = entry;
  const first = invoices[0] ?? { snapshot: record.quote, status: "pending" };
  const base = historyCard(first, lookup);

  if (first.shared) return sharedGridCard(first, base, lookup);

  const label = type !== "regular" && translate("HistoryType" + type);

  if (entry.individual || type === "regular" || type === "recurring")
    return { ...base, typeLabel: label };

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

function pageEntries(state, fields, range) {
  return historyEntries(
    state.invoices,
    fields,
    state.records,
    game.user.isGM,
    range,
    state.pending,
  );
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
  const entries = pageEntries(state, fields, range);
  const grid = () => historyGrid(entries, state, lookup, fields, range);

  if (!entryId) return grid();

  const all = pageEntries(state, {});
  const entry = entries.find((row) => row.id === entryId) ?? all.find((row) => row.id === entryId);
  const invoice = state.invoices.find((row) => row.id === entryId);

  if (invoice?.shared) return { record: sharedHistoryDetail(invoice, lookup) };
  if (invoice) return individualRecord(state, invoice, all, lookup);
  if (entry) return { overview: overview(entry, all, lookup, state) };

  return grid();
}

function historyGrid(entries, { filters, actions }, lookup, fields, range) {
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
    groups: groupedHistory(shown, clock, unit, display, oldestFirst, actions.calendar.history),
    filtered: Object.values(fields).some(Boolean) || Boolean(range),
    excluded: clock === "game" ? excluded : undefined,
  };
}

export function historyBreadcrumb(detail, pending) {
  return {
    collection: pending
      ? translate(game.user.isGM ? "InvoiceTab" : "PendingNavigation")
      : translate(game.user.isGM ? "ManagerHistory" : "MyHistory"),
    current: detail?.title,
    ancestors: detail?.parent ? [detail.parent] : [],
  };
}
