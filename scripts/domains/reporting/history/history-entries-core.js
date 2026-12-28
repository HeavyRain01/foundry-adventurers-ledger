import { HISTORY_TYPE } from "./history-options-core.js";
import { SERIES } from "../../scheduling/series-summary.js";
import { versionFields } from "../../../core/revisions.js";
import { filterInvoices } from "./history-core.js";
import {
  BATCH,
  groupQuotes,
  invoicePair,
  pairKey,
} from "../../transactions/issuance/issuance-core.js";
import { CREATED_EVENT, statusEvents } from "../../transactions/invoices/status-history-core.js";

export const createdEvent = (invoice) =>
  statusEvents(invoice).find((event) => event.type === CREATED_EVENT);

export function historyGroupId(kind, groupId, occurrence) {
  return JSON.stringify([kind, groupId, occurrence]);
}

function occurrenceRoster(record, number) {
  const state = versionFields(record?.revisions ?? [], number);

  if (!state) return record;

  const quotes = groupQuotes(state);

  return { ...record, name: state.name, quote: quotes[0], pairs: quotes.map(invoicePair) };
}

function singleType(invoice, kind, series) {
  if (invoice.shared) return HISTORY_TYPE.SHARED;

  return kind === SERIES && !series.schedule?.once ? HISTORY_TYPE.RECURRING : HISTORY_TYPE.REGULAR;
}

function collect(invoices, records, isGM) {
  const groups = new Map();
  const entries = [];

  for (const invoice of invoices) {
    const { series, batch } = invoice.snapshot;
    const kind = series?.id ? SERIES : batch?.id && isGM ? BATCH : HISTORY_TYPE.REGULAR;
    const association = invoice.snapshot[kind];
    const record = isGM && records.get(historyGroupId(kind, association?.id));
    const key = historyGroupId(
      kind,
      association?.id,
      kind === SERIES ? series.occurrence || invoice.id : null,
    );

    if (kind === HISTORY_TYPE.REGULAR || !isGM) {
      entries.push({
        id: invoice.id,
        type: singleType(invoice, kind, series),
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
      type: count > 1 ? HISTORY_TYPE.MASS : HISTORY_TYPE.REGULAR,
      id: count > 1 ? entry.id : entry.invoices[0].id,
    };
  if (entry.kind === BATCH) return { ...entry, type: HISTORY_TYPE.MASS };
  if (count > 1) return { ...entry, type: HISTORY_TYPE.COMBINED };

  return { ...entry, type: HISTORY_TYPE.RECURRING, id: entry.invoices[0].id };
}

function addUnissued(entries, records) {
  const issued = new Set(
    entries.map((entry) => {
      const { series, batch } = entry.invoices[0].snapshot;

      return historyGroupId(entry.kind, series?.id || batch?.id);
    }),
  );

  for (const record of records) {
    if (record.kind === SERIES || issued.has(historyGroupId(record.kind, record.id))) continue;
    entries.push({
      id: historyGroupId(record.kind, record.id, null),
      record,
      invoices: [],
      type: HISTORY_TYPE.MASS,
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
    !(
      type === HISTORY_TYPE.COMBINED &&
      [HISTORY_TYPE.MASS, HISTORY_TYPE.RECURRING].includes(fields.type)
    )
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

export function historyEntries(invoices, fields, records, isGM, range, individual = false) {
  const roster = isGM ? records : [];
  const lookup = new Map(roster.map((record) => [historyGroupId(record.kind, record.id), record]));
  const entries = collect(invoices, lookup, isGM);

  if (isGM && !individual) addUnissued(entries, roster);

  const filtered = entries.map((entry) => matched(entry, fields, range)).filter(Boolean);

  if (!individual) return filtered;

  return filtered.flatMap(({ invoices, type }) =>
    invoices.map((invoice) => ({ id: invoice.id, type, invoices: [invoice], individual: true })),
  );
}
