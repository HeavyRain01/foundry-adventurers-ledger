import { addReportedAmount } from "../core/amount.js";
import { chargeProgress } from "./contribution-core.js";
import { filterInvoices } from "./history-core.js";
import { pairKey } from "./issuance-core.js";
import { statusEvents } from "./status-history-core.js";
import { tenderKey } from "./tender-core.js";

function groupFor(groups, kind, groupId) {
  const key = kind + ":" + groupId;
  if (!groups.has(key)) groups.set(key, { key, kind, invoices: [], unsent: [], activity: 0 });
  return groups.get(key);
}

function collectInvoices(groups, invoices, isGM) {
  const singles = [];
  for (const invoice of invoices) {
    const { series, batch } = invoice.snapshot;
    const activity = statusEvents(invoice).at(-1)?.timestamp ?? 0;
    const kind = series?.id ? "series" : isGM && batch?.id ? "batch" : null;
    if (!kind) singles.push({ invoice, activity });
    else {
      const group = groupFor(groups, kind, invoice.snapshot[kind].id);
      group.invoices.push(invoice);
      group.activity = Math.max(activity, group.activity);
    }
  }
  return singles;
}

function matchesPair(pair, fields) {
  return (
    (!fields.actorId || fields.actorId === pair.actorId) &&
    (!fields.recipientId || fields.recipientId === pair.recipientId)
  );
}

function addRoster(groups, records, invoices, fields) {
  const delivered = new Map();
  for (const { snapshot } of invoices) {
    const key = snapshot.series?.id
      ? "series:" + snapshot.series.id
      : "batch:" + snapshot.batch?.id;
    if (!delivered.has(key)) delivered.set(key, new Set());
    delivered.get(key).add(pairKey(snapshot));
  }
  for (const record of records) {
    const key = record.kind + ":" + record.id;
    const issued = delivered.get(key);
    const pairs = record.pairs.filter((pair) => matchesPair(pair, fields));
    const pending = fields.status ? [] : pairs.filter((pair) => !issued?.has(pairKey(pair)));
    const future = record.kind === "series" && !issued && pending.length;
    if (!groups.has(key) && !future && !(record.kind === "batch" && pending.length)) continue;
    const group = groupFor(groups, record.kind, record.id);
    group.record = record;
    group.unsent = future || record.kind === "batch" ? pending : [];
  }
}

export function groupedHistory(invoices, fields, records, isGM) {
  const groups = new Map();
  const singles = collectInvoices(groups, filterInvoices(invoices, fields), isGM);
  if (isGM) addRoster(groups, records, invoices, fields);
  return [...singles, ...groups.values()].sort(
    (first, second) =>
      Number(!first.invoice && !first.invoices.length) -
        Number(!second.invoice && !second.invoices.length) ||
      second.activity - first.activity ||
      (first.record?.dueSeconds ?? Infinity) - (second.record?.dueSeconds ?? Infinity),
  );
}

export function groupAmounts(invoices) {
  const totals = new Map();
  for (const invoice of invoices) {
    for (const { line, paid, remaining } of chargeProgress(invoice)) {
      const owner = line.match?.type === "owned" ? invoice.snapshot.actorId : null;
      const key = JSON.stringify([tenderKey(line), line.unit, owner]);
      const total = totals.get(key) ?? { label: line.label, issued: 0n, paid: 0n, due: 0n };
      total.issued = addReportedAmount(total.issued, line.amount);
      total.paid = addReportedAmount(total.paid, paid);
      if (invoice.status !== "denied") total.due = addReportedAmount(total.due, remaining);
      totals.set(key, total);
    }
  }
  return [...totals.values()];
}

export function historyOccurrences(invoices) {
  const buckets = new Map();
  const issued = (invoice) =>
    statusEvents(invoice).find((event) => event.type === "created")?.timestamp ?? 0;
  for (const invoice of [...invoices].sort((first, second) => issued(second) - issued(first))) {
    const key = invoice.snapshot.series.occurrence || invoice.id;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(invoice);
  }
  return [...buckets.values()];
}
