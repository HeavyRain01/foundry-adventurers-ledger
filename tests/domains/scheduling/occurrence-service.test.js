import assert from "node:assert/strict";
import test from "node:test";
import { gregorianCalendar } from "../../../scripts/domains/calendar/gregorian-core.js";
import { createOccurrenceService } from "../../../scripts/domains/scheduling/occurrence-service.js";

const calendar = { ...gregorianCalendar("en", { utc: true }), key: "moon", now: () => 7300 };
const timer = { key: "moon", due: 60, rule: { kind: "hourly" }, label: "00:01" };

function fixture() {
  const events = [];
  const state = { active: true, calendar, record: { id: "series", timer }, events };
  const repository = {
    isAuthority: () => state.active,
    list: async () => [state.record],
    get: async () => state.record,
    locked: async (seriesId, work) => {
      events.push(seriesId);
      state.beforeLock?.();
      await work();
    },
    save: async (record) => {
      events.push("save");
      state.record = record;
    },
  };
  const issuance = {
    issueEarly: async () => events.push("early"),
    issueOccurrence: async (seriesId, occurrence) => {
      events.push(occurrence);

      return state.failure ?? {};
    },
  };

  return Object.assign(state, createOccurrenceService(dependencies(state, repository, issuance)));
}

function dependencies(state, repository, issuance) {
  return {
    repository,
    issuance,
    notes: { sync: () => state.events.push("sync") },
    scheduleCalendar: () => state.calendar,
    capture: () => ({ display: "today" }),
    reportError: assert.fail,
    warn: (message) => state.events.push(message),
  };
}

test("a missing or different clock suspends the timer until its original clock returns", async () => {
  const state = fixture();

  for (const clock of [null, { ...calendar, key: "other" }]) {
    state.calendar = clock;
    await state.scan();
  }
  assert.deepEqual(state.events, []);
  state.calendar = calendar;
  await state.scan();
  await state.scan();
  assert.deepEqual(state.events, ["series", "world:60", "save", "sync"]);
  assert.equal(state.record.issuedCount, 1);
  assert.equal(state.record.timer.due, 10860);
  assert.equal(timer.due, 60);
});

test("recheck the record, authority and clock after acquiring the series lock", async () => {
  for (const patch of [
    { active: false },
    { calendar: null },
    { calendar: { ...calendar, key: "other" } },
    { record: null },
    { record: { timer, cancelled: true } },
    { record: { timer, calendarPending: true } },
    { record: { timer: { ...timer, due: 8100 } } },
  ]) {
    const state = fixture();

    state.beforeLock = () => Object.assign(state, patch);
    await state.scan();
    assert.deepEqual(state.events, ["series"]);
  }
});

test("a missing recipient keeps the occurrence key for retry and advances only on success", async () => {
  const state = fixture();

  state.failure = { error: "InvalidRecipient" };
  await state.scan();
  assert.equal(state.record.timer, timer);
  state.failure = null;
  await state.scan();
  assert.deepEqual(state.events, [
    "series",
    "world:60",
    "InvalidRecipient",
    "series",
    "world:60",
    "save",
    "sync",
  ]);
});

test("early issue finishes a bounded series, manual issue keeps its own occurrence counter", async () => {
  const state = fixture();

  state.record = { id: "series", timer: { ...timer, due: 8100, final: 8100 } };
  await state.issueNow(state.record);
  assert.equal(state.record.timer.due, null);
  assert.deepEqual(await state.issueNow(state.record), { error: "ScheduleChanged" });
  await state.issueNow({ id: "manual", issuedCount: 3 });
  assert.equal(state.record.lastIssued, "today");
  assert.equal(state.record.issuedCount, 4);
  assert.deepEqual(state.events, ["early", "save", "sync", "manual:3", "save"]);
});
