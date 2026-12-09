import { filterInvoices } from "./history-core.js";
import { groupQuotes, invoicePair, pairKey } from "./issuance-core.js";
import { statusEvents } from "./status-history-core.js";

export const createdEvent = (invoice) =>
  statusEvents(invoice).find((event) => event.type === "created");

function identity(kind, groupId, occurrence) {
  return JSON.stringify([kind, groupId, occurrence]);
}

function occurrenceRoster(record, number) {
  const state = record?.revisions?.find((version) => version.number === number)?.configuration;
  if (!state) return record;
  const quotes = groupQuotes(state);
  return { ...record, name: state.name, quote: quotes[0], pairs: quotes.map(invoicePair) };
}

function collect(invoices, records, isGM) {
  const groups = new Map();
  const entries = [];
  for (const invoice of invoices) {
    const { series, batch } = invoice.snapshot;
    const kind = series?.id ? "series" : batch?.id && isGM ? "batch" : "regular";
    const association = invoice.snapshot[kind];
    const record = isGM && records.get(identity(kind, association?.id));
    const key = identity(
      kind,
      association?.id,
      kind === "series" ? series.occurrence || invoice.id : null,
    );
    if (kind === "regular" || !isGM) {
      entries.push({
        id: invoice.id,
        type: kind === "series" && !series.schedule?.once ? "recurring" : "regular",
        invoices: [invoice],
      });
      continue;
    }
    if (!groups.has(key)) {
      const roster = occurrenceRoster(record, series?.revision);
      groups.set(key, { id: key, kind, record: roster, invoices: [] });
    }
    groups.get(key).invoices.push(invoice);
  }
  return [...entries, ...groups.values()].map(classify);
}

function classify(entry) {
  if (entry.type) return entry;
  const count = Math.max(entry.invoices.length, entry.record?.pairs.length ?? 0);
  if (entry.invoices[0]?.snapshot.series?.schedule?.once)
    return {
      ...entry,
      type: count > 1 ? "mass" : "regular",
      id: count > 1 ? entry.id : entry.invoices[0].id,
    };
  if (entry.kind === "batch") return { ...entry, type: "mass" };
  if (count > 1) return { ...entry, type: "combined" };
  return { ...entry, type: "recurring", id: entry.invoices[0].id };
}

function addUnissued(entries, records) {
  const issued = new Set(
    entries.map((entry) => {
      const { series, batch } = entry.invoices[0].snapshot;
      return identity(entry.kind, series?.id || batch?.id);
    }),
  );
  for (const record of records) {
    if (record.kind === "series" || issued.has(identity(record.kind, record.id))) continue;
    entries.push({
      id: identity(record.kind, record.id, null),
      record,
      invoices: [],
      type: record.kind === "series" ? "scheduled" : "mass",
    });
  }
}

function pendingPairs(entry, fields) {
  const record = entry.record;
  const delivered = new Set(entry.invoices.map((invoice) => pairKey(invoice.snapshot)));
  return (record?.pairs ?? []).filter(
    (pair) =>
      !delivered.has(pairKey(pair)) &&
      (!fields.actorId || fields.actorId === pair.actorId) &&
      (!fields.recipientId || fields.recipientId === pair.recipientId),
  );
}

function matched(entry, fields, range) {
  const { type, record } = entry;
  if (
    fields.type &&
    fields.type !== type &&
    !(type === "combined" && ["mass", "recurring"].includes(fields.type))
  )
    return;
  const invoices = filterInvoices(entry.invoices, fields).filter(
    (invoice) => !range || range.includesInvoice(invoice),
  );
  const unsent = pendingPairs(entry, fields);
  if (
    !invoices.length &&
    (entry.invoices.length ||
      fields.status ||
      !unsent.length ||
      (range && !range.includesSchedule(record)))
  )
    return;
  return { ...entry, invoices, unsent };
}

export function historyEntries(invoices, fields, records, isGM, range) {
  const roster = isGM ? records : [];
  const lookup = new Map(roster.map((record) => [identity(record.kind, record.id), record]));
  const entries = collect(invoices, lookup, isGM);
  if (isGM) addUnissued(entries, roster);
  return entries.map((entry) => matched(entry, fields, range)).filter(Boolean);
}

export function earlierEntries(entry, entries) {
  const first = entry.invoices[0];
  const series = first?.snapshot.series;
  if (!series?.id) return [];
  const issued = (row) =>
    Math.min(...row.invoices.map((invoice) => createdEvent(invoice)?.timestamp ?? Infinity));
  return entries
    .filter(
      (row) =>
        row.invoices[0]?.snapshot.series?.id === series.id &&
        row.invoices[0].snapshot.series.occurrence !== series.occurrence &&
        Number.isFinite(issued(entry)) &&
        issued(row) < issued(entry),
    )
    .sort((first, second) => issued(second) - issued(first));
}
