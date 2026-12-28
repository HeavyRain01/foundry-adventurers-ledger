import { seriesLock } from "../../persistence/schedule-repository.js";
import { SERIES } from "../../../domains/scheduling/series-summary.js";
import { LOCALE_PREFIX, MODULE_ID } from "../../../core/identity.js";
import { CALENDARIA_PROVIDER_ID, calendariaAPI, calendariaCapture } from "./calendaria-provider.js";

const CALENDAR_ERROR = Object.freeze({
  AUTHORITY: "CalendarAuthority",
  MISMATCH: "CalendarMismatch",
  UNAVAILABLE: "CalendarUnavailable",
});

function calendarContext() {
  const api = calendariaAPI();
  const calendar = api?.getActiveCalendar();

  if (!calendar?.metadata?.id) return null;

  const { hoursPerDay = 24, minutesPerHour = 60, secondsPerMinute = 60 } = calendar.days ?? {};

  return {
    api,
    calendarId: calendar.metadata.id,
    daySeconds: hoursPerDay * minutesPerHour * secondsPerMinute,
  };
}

function noteSubject(seriesId) {
  return `JournalEntry.${seriesId}`;
}

function findNote({ api, calendarId }, series) {
  const linked = series.trigger && api.getNote(series.trigger.noteId);

  return (
    linked ??
    api
      .getAllNotes()
      .find(
        (note) =>
          note.calendarId === calendarId &&
          note.flagData.subjects?.includes(noteSubject(series.id)),
      )
  );
}

async function saveLink(records, context, series, due) {
  const { api, calendarId } = context;

  if (series.trigger && series.trigger.calendarId !== calendarId)
    return { error: CALENDAR_ERROR.MISMATCH };

  const existing = findNote(context, series);
  const note =
    existing ??
    (await api.createNote({
      name: game.i18n.format(`${LOCALE_PREFIX}.CalendarTriggerTitle`, { id: series.id }),
      startDate: api.timestampToDate(due),
      allDay: false,
      visibility: "secret",
      subjects: [noteSubject(series.id)],
      openSheet: false,
    }));

  if (!note) throw Error("Could not create the Calendaria invoice trigger.");
  if (series.trigger?.noteId !== note.id) {
    if (!(await records.linkSeries(series, { noteId: note.id, calendarId })))
      throw Error("Could not save the Calendaria invoice trigger link.");
  }

  return { noteId: note.id };
}

async function advanceTrigger({ api, daySeconds, calendarId }, series, noteId, early = false) {
  const startDate = api.getNote(noteId)?.flagData.startDate;

  if (!startDate) return { error: CALENDAR_ERROR.UNAVAILABLE };

  const due = api.dateToTimestamp(startDate);

  if (!early && due > game.time.worldTime) return {};

  const moduleApi = game.modules.get(MODULE_ID).api;

  // Calendaria 1.4.11 only fires this hook when the note's start date is crossed.
  const interval = series.days * daySeconds;
  const periods = Math.max(1, Math.floor((game.time.worldTime - due) / interval) + 1);
  const occurrence = await moduleApi.issueOccurrence(series.id, `calendaria:${calendarId}:${due}`, {
    occurrenceTime: calendariaCapture(due)?.display,
    planned: calendariaCapture(due + periods * interval)?.display,
  });

  if (occurrence.error) return occurrence;
  if (!(await api.updateNote(noteId, { startDate: api.timestampToDate(due + periods * interval) })))
    throw Error("Could not advance the Calendaria invoice trigger.");

  return {};
}

function withCalendarSeries(records, repository) {
  return async (seriesId, task) => {
    if (!repository.isAuthority()) return { error: CALENDAR_ERROR.AUTHORITY };

    let outcome = { error: CALENDAR_ERROR.AUTHORITY };

    await repository.withIssuanceLock(seriesLock(seriesId), async () => {
      const context = calendarContext();
      const series = context && (await records.get(SERIES, seriesId));

      if (!context) outcome = { error: CALENDAR_ERROR.UNAVAILABLE };
      else if (!series) outcome = { error: "MissingSeries" };
      else outcome = await task(context, series);
    });

    return outcome;
  };
}

export function calendariaTriggers(records, repository, listSeries) {
  const withSeries = withCalendarSeries(records, repository);

  return {
    sync: (series) => syncTracked(records, series),
    early: (series) => {
      const context = calendarContext();

      return context?.calendarId === series.trigger.calendarId
        ? advanceTrigger(context, series, series.trigger.noteId, true)
        : { error: CALENDAR_ERROR.MISMATCH };
    },
    triggered: (event, scan) => triggered(event, repository, listSeries, withSeries, scan),
  };
}

async function syncNote(records, series) {
  const context = calendarContext();
  const tracked = series.timer && JSON.parse(series.timer.key)[0] === CALENDARIA_PROVIDER_ID;

  if (!tracked && !series.trigger) return;
  if (!context || (series.trigger && context.calendarId !== series.trigger.calendarId))
    throw Error("Calendar unavailable.");
  if (series.cancelled || series.timer?.due === null || (series.timer && !tracked)) {
    const note = findNote(context, series);

    if (note && !(await context.api.deleteNote(note.id)))
      throw Error("Could not retire calendar note.");
    if (series.trigger) await records.linkSeries(series, null);

    return;
  }
  if (!tracked || series.timer.key !== JSON.stringify([CALENDARIA_PROVIDER_ID, context.calendarId]))
    return;

  const linked = await saveLink(records, context, series, series.timer.due);

  if (linked.error) throw Error(linked.error);

  const start = context.api.getNote(linked.noteId)?.flagData.startDate;

  if (
    start &&
    context.api.dateToTimestamp(start) !== series.timer.due &&
    !(await context.api.updateNote(linked.noteId, {
      startDate: context.api.timestampToDate(series.timer.due),
    }))
  )
    throw Error("Could not move calendar note.");
}

async function triggered(event, repository, listSeries, withSeries, scan) {
  if (!event?.id || event.isReminder || !calendarContext() || !repository.isAuthority()) return;

  const series = (await listSeries()).find((entry) => entry.trigger?.noteId === event.id);

  if (!series || series.cancelled) return;
  if (series.timer) return scan();

  return withSeries(series.id, (context, current) => {
    if (
      !current.cancelled &&
      !current.timer &&
      current.trigger?.noteId === event.id &&
      current.trigger.calendarId === context.calendarId
    )
      return advanceTrigger(context, current, event.id);

    return {};
  });
}

async function syncTracked(records, series) {
  try {
    await syncNote(records, series);
    if (series.calendarPending)
      await records.reseal(SERIES, {
        ...(await records.get(SERIES, series.id)),
        calendarPending: false,
      });

    return true;
  } catch (error) {
    console.error(error);
    await records.reseal(SERIES, {
      ...(await records.get(SERIES, series.id)),
      calendarPending: true,
    });

    return false;
  }
}
