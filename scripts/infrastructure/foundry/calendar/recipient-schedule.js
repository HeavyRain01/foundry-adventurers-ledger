import { calendariaAPI, calendariaCapture } from "./calendaria-provider.js";

function readableNote(noteId, recipientId) {
  if (!noteId) return null;

  const api = calendariaAPI();
  const recipient = game.users.get(recipientId);
  const note = api?.getNote(noteId);

  if (!recipient || !note || note.flagData?.visibility !== "visible") return null;
  if (note.calendarId !== api.getActiveCalendar()?.metadata?.id) return null;

  const page = game.journal.get(note.journalId)?.pages.get(note.id);

  return page?.testUserPermission(recipient, "OBSERVER") ? note : null;
}

export function publicScheduleLink(series, recipientId) {
  const note = readableNote(series.trigger?.noteId, recipientId);

  return note ? { noteId: note.id } : {};
}

export function currentNextInvoice(series, recipientId) {
  const note = readableNote(series?.schedule?.noteId, recipientId);

  if (!note?.flagData.startDate || !note.flagData.subjects?.includes(`JournalEntry.${series.id}`))
    return null;

  const seconds = calendariaAPI().dateToTimestamp(note.flagData.startDate);

  return seconds > game.time.worldTime ? calendariaCapture(seconds)?.display : null;
}
