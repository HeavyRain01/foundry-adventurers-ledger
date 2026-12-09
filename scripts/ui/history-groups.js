import {
  groupedHistory,
  groupAmounts,
  historyOccurrences,
} from "../invoices/history-groups-core.js";
import { historyOutcome } from "../invoices/history-core.js";
import { statusEvents } from "../invoices/status-history-core.js";
import { translate } from "./dialogs.js";
import { historyCard, historyLookups, historyOutcomeLabel } from "./history-record.js";
import { scheduleContext } from "./recipient-invoice.js";

function invoiceRow(invoice) {
  const snapshot = invoice.snapshot;
  const outcome = historyOutcome(invoice);
  const amounts = groupAmounts([invoice]).flatMap(({ label, due, paid }) => {
    if (!due && !paid) return [];
    return translate(due ? "GroupDueAmount" : "GroupPaidAmount", {
      label,
      amount: String(due || paid),
    });
  });
  return {
    id: invoice.id,
    actor: snapshot.actorName,
    user: game.user.isGM && snapshot.recipientName,
    outcome,
    status: historyOutcomeLabel(outcome),
    showStatus: !amounts.length || !["paid", "pending"].includes(outcome),
    amounts,
  };
}

function occurrenceRows(invoices) {
  return historyOccurrences(invoices).map((bucket, index) => {
    const first = bucket[0];
    const created = statusEvents(first).find((event) => event.type === "created");
    const schedule = first.snapshot.series.schedule;
    const date =
      schedule?.occurrenceTime ||
      schedule?.issued ||
      created?.gameTime?.display ||
      (created && new Date(created.timestamp).toLocaleString(game.i18n.lang));
    const rows = bucket.map(invoiceRow);
    if (rows.length === 1) rows[0].date = date;
    return {
      heading:
        rows.length > 1
          ? date || translate("GroupOccurrence")
          : !index && translate("GroupIssuedRows"),
      rows,
    };
  });
}

function nextIssue(record, first) {
  if (record?.next) return translate("GroupNextDue", { date: record.next });
  if (record && !record.trigger) return translate("GroupManual");
  if (!first?.series.schedule) return record?.trigger && translate("InvoiceScheduleUnknown");
  if (first.series.schedule.manual) return translate("GroupManual");
  const schedule = scheduleContext(first.series, first.recipientId);
  return [schedule.nextLabel, schedule.nextTime].join(" · ");
}

function seriesSummary(group, first) {
  const days = group.record?.days ?? first?.series.schedule?.days;
  return [
    days && translate("InvoiceRepeat", { days }),
    nextIssue(group.record, first),
    translate("GroupIssuedCount", { count: group.invoices.length }),
  ]
    .filter(Boolean)
    .join(" · ");
}

function groupSections(batch, invoices, unsent) {
  const pending = unsent.map((pair) => ({
    actor: pair.actorName,
    user: pair.recipientName,
    status: translate(batch ? "Unsent" : "GroupNextIssue"),
  }));
  return batch
    ? [{ heading: translate("GroupRecipients"), rows: [...invoices.map(invoiceRow), ...pending] }]
    : invoices.length
      ? occurrenceRows(invoices)
      : [{ rows: pending }];
}

function groupCard(group, expanded) {
  const { invoices, record, unsent, key } = group;
  const first =
    group.kind === "series" ? historyOccurrences(invoices)[0]?.[0].snapshot : invoices[0]?.snapshot;
  const batch = group.kind === "batch";
  const count = invoices.length;
  const purpose = batch ? "GroupMass" : count ? "GroupSeries" : "GroupScheduled";
  const summary = batch
    ? translate("GroupDelivery", { count, total: count + unsent.length })
    : seriesSummary(group, first);
  return {
    key,
    expanded: expanded.has(key),
    purpose: translate(purpose),
    title: record?.name || first?.series?.name || translate(purpose),
    summary,
    sections: expanded.has(key) ? groupSections(batch, invoices, unsent) : [],
    totals: groupAmounts(invoices).map(({ label, issued, paid, due }) =>
      translate(batch ? "GroupAmounts" : "GroupSeriesAmounts", {
        label,
        issued: String(issued),
        paid: String(paid),
        due: String(due),
      }),
    ),
  };
}

export function gridContext(state) {
  const fields = Object.fromEntries(
    Array.from(state.filters.querySelectorAll("select"), (field) => [field.name, field.value]),
  );
  const lookup = historyLookups(state.actions);
  const entries = groupedHistory(state.invoices, fields, state.records, game.user.isGM);
  return {
    rows: entries.map((entry) =>
      entry.invoice
        ? historyCard(entry.invoice, lookup)
        : { group: groupCard(entry, state.expanded) },
    ),
    filtered: Object.values(fields).some(Boolean),
  };
}
