import { LOCALE_PREFIX, MODULE_ID } from "../core/identity.js";

const SUPPORTED_VERSION = "1.4.11";

function calendarContext() {
  const module = game.modules.get("calendaria");
  if (!module?.active || module.version !== SUPPORTED_VERSION) return null;
  const api = globalThis.CALENDARIA?.api;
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

async function saveLink(records, context, series) {
  const { api, calendarId, daySeconds } = context;
  if (series.trigger && series.trigger.calendarId !== calendarId)
    return { error: "CalendarMismatch" };
  const existing = findNote(context, series);
  const note =
    existing ??
    (await api.createNote({
      name: game.i18n.format(`${LOCALE_PREFIX}.CalendarTriggerTitle`, { id: series.id }),
      startDate: api.timestampToDate(game.time.worldTime + series.days * daySeconds),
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

async function advanceTrigger({ api, daySeconds, calendarId }, series, noteId) {
  const startDate = api.getNote(noteId)?.flagData.startDate;
  if (!startDate) return {};
  const due = api.dateToTimestamp(startDate);
  if (due > game.time.worldTime) return {};
  const moduleApi = game.modules.get(MODULE_ID).api;
  const occurrence = await moduleApi.issueOccurrence(series.id, `calendaria:${calendarId}:${due}`);
  if (occurrence.error) return occurrence;
  // Calendaria 1.4.11 only fires this hook when the note's start date is crossed.
  const interval = series.days * daySeconds;
  const periods = Math.floor((game.time.worldTime - due) / interval) + 1;
  if (!(await api.updateNote(noteId, { startDate: api.timestampToDate(due + periods * interval) })))
    throw Error("Could not advance the Calendaria invoice trigger.");
  return {};
}

function seriesLock(records, repository) {
  return async (seriesId, task) => {
    if (!repository.isAuthority()) return { error: "CalendarAuthority" };
    let outcome = { error: "CalendarAuthority" };
    await repository.withIssuanceLock(`series:${seriesId}`, async () => {
      const context = calendarContext();
      const series = context && (await records.get("series", seriesId));
      if (!context) outcome = { error: "CalendarUnavailable" };
      else if (!series) outcome = { error: "MissingSeries" };
      else outcome = await task(context, series);
    });
    return outcome;
  };
}

export function calendariaTriggers(records, repository, listSeries) {
  const withSeries = seriesLock(records, repository);
  return {
    available: () => Boolean(calendarContext()),
    link: (seriesId) =>
      withSeries(seriesId, async (context, series) => {
        const linked = await saveLink(records, context, series);
        if (linked.error) return linked;
        const outcome = await advanceTrigger(context, series, linked.noteId);
        return outcome.error ? outcome : linked;
      }),
    async triggered(event) {
      if (!event?.id || event.isReminder || !calendarContext() || !repository.isAuthority()) return;
      const series = (await listSeries()).find((entry) => entry.trigger?.noteId === event.id);
      if (!series) return;
      return withSeries(series.id, (context, current) => {
        if (
          current.trigger?.noteId === event.id &&
          current.trigger.calendarId === context.calendarId
        )
          return advanceTrigger(context, current, event.id);
        return {};
      });
    },
  };
}
