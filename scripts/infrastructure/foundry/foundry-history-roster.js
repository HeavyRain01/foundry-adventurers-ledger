import { SERIES } from "../../domains/scheduling/series-summary.js";
import { calendariaAPI, calendariaCapture } from "./calendar/calendaria-provider.js";
import {
  BATCH,
  groupQuotes,
  invoicePair,
} from "../../domains/transactions/issuance/issuance-core.js";

export function dueDate(series) {
  if (series.timer)
    return {
      dueSeconds: series.timer.due,
      next: series.timer.label,
      completed: series.timer.due === null,
    };
  if (!series.trigger) return {};

  const api = calendariaAPI();

  if (api?.getActiveCalendar()?.metadata?.id !== series.trigger.calendarId || !api) return {};

  const note = api.getNote(series.trigger.noteId);

  if (!note?.flagData.startDate || note.calendarId !== series.trigger.calendarId) return {};

  const dueSeconds = api.dateToTimestamp(note.flagData.startDate);

  return { dueSeconds, next: calendariaCapture(dueSeconds)?.display };
}

async function historyRoster(issuance) {
  if (!game.user.isGM) return [];

  const [series, batches] = await Promise.all([issuance.historySeries(), issuance.listBatches()]);

  return [
    ...series.map((row) => ({
      id: row.id,
      name: row.name,
      days: row.days,
      trigger: row.trigger,
      quote: groupQuotes(row)[0],
      ...dueDate(row),
      kind: SERIES,
      revisions: row.revisions,
      pairs: groupQuotes(row).map(invoicePair),
    })),
    ...batches.map((row) => ({
      id: row.id,
      name: row.name,
      kind: BATCH,
      quote: groupQuotes(row)[0],
      pairs: groupQuotes(row).map(invoicePair),
    })),
  ];
}

export function historyRepository(list, issuance) {
  return {
    viewer: () => ({ id: game.user?.id, isGM: game.user?.isGM }),
    list,
    roster: () => historyRoster(issuance),
  };
}
