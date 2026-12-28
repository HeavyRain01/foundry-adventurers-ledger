import { invoicePair } from "../../transactions/issuance/issuance-core.js";
import { SERIES } from "../../scheduling/series-summary.js";
import { pendingInvoices } from "../../transactions/invoices/pending-core.js";
import { sharedHistory } from "../shared-reports-core.js";
import { reportBounds } from "../report-ranges-core.js";
import { REPORT_RANGE } from "../report-options-core.js";
import { historyParticipants } from "./history-core.js";
import { createdEvent, historyEntries } from "./history-entries-core.js";
import { HISTORY_CLOCK, HISTORY_ORDER, UNGROUPED, historyTypes } from "./history-options-core.js";
import { orderHistory } from "./history-order-core.js";
import { historyPeriods } from "./history-periods-core.js";

/** A list may already contain shared rows for a different viewer. Only the
 * authenticated identity can select the subject and the visible share set. */
export function visibleHistory(rows, { id: userId, isGM }, pending) {
  const visible = rows.flatMap((invoice) => {
    if (invoice.shared) return sharedHistory([invoice.shared], isGM ? null : userId);

    return isGM || invoice.snapshot.recipientId === userId ? [invoice] : [];
  });

  return pending ? pendingInvoices(visible, userId, isGM) : visible;
}

export function historyHeader({ invoices, records, isGM, pending }) {
  const issued = new Set(invoices.map((invoice) => invoice.snapshot.series?.id));
  const subjects = [
    ...invoices.flatMap(historyParticipants),
    ...records
      .filter((record) => record.kind !== SERIES || issued.has(record.id))
      .flatMap((record) => record.pairs),
  ];

  return {
    isGM,
    pending,
    subjects: subjects.map(invoicePair),
    types: historyTypes(isGM),
    count: invoices.length,
    gameDates:
      !pending ||
      invoices.every((row) => Number.isFinite(createdEvent(row)?.gameTime?.worldSeconds)),
  };
}

function issueRange({ range, custom }, { calendar, available } = {}) {
  if (!range || range === REPORT_RANGE.LIFETIME) return;

  const bounds = reportBounds(calendar, range, custom);
  const includes = (time) =>
    available && Number.isFinite(time) && time >= bounds.start && time < bounds.end;

  return {
    includesInvoice: (invoice) => includes(calendar.eventTime(createdEvent(invoice) ?? {})),
    includesSchedule: (record) =>
      includes(calendar.eventTime({ worldSeconds: record?.dueSeconds })),
  };
}

function calendarLookup(resolve) {
  const calendars = new Map();

  return (saved) => {
    const key = JSON.stringify([saved?.providerId, saved?.calendarId]);

    if (!calendars.has(key)) calendars.set(key, resolve(saved));

    return calendars.get(key);
  };
}

function grid(entries, { clock, order, unit = UNGROUPED }, resolve) {
  const oldest = order === HISTORY_ORDER.OLDEST;
  const { shown, excluded } = orderHistory(entries, clock, oldest);

  return {
    shown,
    unit,
    clock,
    groups: historyPeriods(shown, clock, unit, calendarLookup(resolve), oldest),
    excluded: clock === HISTORY_CLOCK.GAME ? excluded : undefined,
  };
}

export function allEntries({ invoices, records, isGM, pending }) {
  return historyEntries(invoices, {}, records, isGM, undefined, pending);
}

/** A group detail can show filtered recipients. Copy, reminders and delivery
 * still need the complete visible occurrence, including unsent recipients. */
export function historySelection(source, selection, provider, resolve) {
  const { invoices, records, isGM, pending } = source;
  const { entryId, fields = {} } = selection;
  const range = issueRange(selection, provider);
  const entries = historyEntries(invoices, fields, records, isGM, range, pending);

  if (entryId) {
    const invoice = invoices.find((row) => row.id === entryId);
    const all = allEntries(source);

    if (invoice) {
      const owner = all.find((row) => row.invoices.some((child) => child.id === entryId));

      return { invoice, owner };
    }

    const complete = all.find((row) => row.id === entryId);
    const entry = entries.find((row) => row.id === entryId) ?? complete;

    if (entry) return { entry, complete };
  }

  return {
    ...grid(entries, selection, resolve),
    filtered: Object.values(fields).some(Boolean) || Boolean(range),
  };
}
