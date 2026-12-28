import assert from "node:assert/strict";
import { test } from "node:test";
import {
  publicScheduleLink,
  currentNextInvoice,
} from "../../../../scripts/infrastructure/foundry/calendar/recipient-schedule.js";

function calendarApi(note) {
  const calendar = {
    metadata: { id: "calendar" },
    name: "Calendar",
    timeToComponents: () => ({ hour: 9, minute: 0, second: 0 }),
  };

  return {
    getNote: (noteId) => noteId === note.id && note,
    getActiveCalendar: () => calendar,
    dateToTimestamp: (day) => day,
    timestampToDate: (day) => ({ day }),
    formatDate: ({ day }) => String(day),
  };
}

function scheduleFixture(context) {
  const recipient = { id: "recipient" };
  const note = {
    id: "note",
    journalId: "journal",
    calendarId: "calendar",
    flagData: { visibility: "secret", startDate: 21, subjects: ["JournalEntry.series"] },
  };
  const page = { testUserPermission: (user) => user === recipient };
  const api = calendarApi(note);

  globalThis.game = {
    modules: new Map([["calendaria", { active: true, version: "1.4.11" }]]),
    journal: new Map([["journal", { pages: new Map([["note", page]]) }]]),
    users: new Map([[recipient.id, recipient]]),
    time: { worldTime: 14 },
    i18n: { localize: (text) => text },
  };
  globalThis.CALENDARIA = { api };
  context.after(() => {
    delete globalThis.CALENDARIA;
    delete globalThis.game;
  });

  return { note, page, recipient, series: { id: "series", trigger: { noteId: "note" } } };
}

test("only a recipient-visible calendar note supplies a live next invoice after rescheduling", (context) => {
  const { note, page, recipient, series } = scheduleFixture(context);

  assert.deepEqual(publicScheduleLink(series, recipient.id), {});
  note.flagData.visibility = "visible";
  series.schedule = publicScheduleLink(series, recipient.id);
  assert.deepEqual(series.schedule, { noteId: "note" });
  assert.equal(currentNextInvoice(series, recipient.id), "21 09:00:00");
  note.flagData.startDate = 28;
  assert.equal(currentNextInvoice(series, recipient.id), "28 09:00:00");
  note.flagData.visibility = "secret";
  assert.equal(currentNextInvoice(series, recipient.id), null);
  note.flagData.visibility = "visible";
  page.testUserPermission = () => false;
  assert.equal(currentNextInvoice(series, recipient.id), null);
  assert.deepEqual(publicScheduleLink(series, recipient.id), {});
  assert.equal(currentNextInvoice({ id: "legacy" }, recipient.id), null);
});
