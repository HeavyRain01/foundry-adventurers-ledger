import test from "node:test";
import assert from "node:assert/strict";
import { createScheduleService } from "../../../scripts/domains/scheduling/schedule-service.js";
import { gregorianCalendar } from "../../../scripts/domains/calendar/gregorian-core.js";
import { updatedTimer } from "../../../scripts/domains/scheduling/schedule-timing-core.js";

const calendar = { ...gregorianCalendar("en", { utc: true }), key: "clock", now: () => 0 };
const draft = { mode: "once", key: "clock", first: 86400, hour: 8, minute: 0 };
const quote = { actorName: "Fox", recipientId: "owner", title: "Room" };

function scheduleRepository(state) {
  return {
    isAuthority: () => state.active,
    currentUserId: () => "gm",
    locked: async (seriesId, work) => {
      state.events.push("lock:" + seriesId);
      await work();
    },
    get: async () => structuredClone(state.record),
    save: async (record) => {
      state.events.push("save");
      state.record = record;
    },
  };
}

function fixture() {
  const state = {
    active: true,
    calendar,
    events: [],
    record: { id: "S", name: "Room", quote, timer: { preset: "once", due: 3600, key: "clock" } },
  };
  const repository = scheduleRepository(state);
  const notices = {
    newId: () => "first",
    changedFields: () => ["title"],
    send: async (notice) => {
      state.events.push("notice:" + notice.id);
    },
  };
  const dependencies = {
    repository,
    notices,
    now: () => 42,
    logError: () => state.events.push("failed"),
    scheduleCalendar: () => state.calendar,
    notes: { sync: async () => state.events.push("sync") },
    prepare: async () => ({ quote }),
    requestScan: () => state.events.push("scan"),
  };

  return Object.assign(state, { dependencies, commands: createScheduleService(dependencies) });
}

test("edit checks the saved stamp and active GM again after preparing a quote", async () => {
  const state = fixture();
  const edit = (record) => state.commands.save(record, {}, [], quote, draft);

  for (const changes of [
    { revision: 3 },
    { cancelled: true },
    { issuedCount: 2 },
    { timer: { due: 50 } },
  ])
    assert.deepEqual(await edit({ ...state.record, ...changes }), { error: "ScheduleChanged" });
  state.dependencies.prepare = async () => {
    state.active = false;

    return { quote };
  };
  assert.deepEqual(await edit(state.record), { error: "IssuanceAuthority" });
  assert.deepEqual(await state.commands.cancel(state.record), { error: "IssuanceAuthority" });
  assert.deepEqual(state.events, Array(5).fill("lock:S"));
});

test("cancel saves first. An interrupted notice retries by ID without a new revision", async () => {
  const state = fixture();
  const send = state.dependencies.notices.send;
  const original = state.record;

  state.dependencies.notices.send = async () => {
    throw Error("offline");
  };
  assert.deepEqual(await state.commands.cancel(original), { warning: "ScheduleNoticePending" });
  assert.deepEqual(state.events, ["lock:S", "save", "sync", "failed"]);
  assert.equal(state.record.revision, 1);
  assert.equal(state.record.cancelled, true);
  assert.equal(state.record.notices[0].previous, "Fox");
  assert.equal(state.record.notices[0].current, "");
  assert.deepEqual(await state.commands.cancel(original), { error: "ScheduleChanged" });
  state.dependencies.notices.send = send;
  await state.commands.retry(state.record);
  await state.commands.retry(state.record);
  assert.equal(state.record.revision, 1);
  assert.deepEqual(state.record.notices, []);
  assert.deepEqual(
    state.events.filter((event) => event.startsWith("notice:")),
    ["notice:first"],
  );
});

test("editing unavailable recipients or changing the clock during confirmation never saves", async () => {
  const state = fixture();
  const edit = () => state.commands.save(state.record, {}, [], quote, draft);

  state.dependencies.prepare = async () => ({ error: "InvalidRecipient" });
  assert.deepEqual(await edit(), { error: "InvalidRecipient" });
  state.dependencies.prepare = async () => {
    state.calendar = null;

    return { quote };
  };
  assert.deepEqual(await edit(), { error: "ScheduleUnavailable" });
  assert.deepEqual(state.events, ["lock:S", "lock:S"]);
  assert.equal(updatedTimer(state.record, { preserve: true }, null), state.record.timer);
});

test("a queue resolves the live clock after preparation and delegates creation to issuance", async () => {
  const state = fixture();
  const queue = () => state.commands.queue({}, [], quote, draft);

  state.calendar = null;
  assert.deepEqual(await queue(), { error: "ScheduleUnavailable" });
  state.calendar = calendar;
  state.dependencies.issuance = {
    createSeries: (definition, stamp) => {
      assert.equal(stamp, 42);
      assert.equal(definition.timer.due, 115200);
      assert.equal(definition.name, "Room");
      state.events.push("create");

      return { id: "S" };
    },
  };
  assert.deepEqual(await queue(), { seriesId: "S", warning: null });
  assert.deepEqual(state.events, ["create", "lock:S", "sync", "scan"]);
});

test("manual day limits are inclusive and do not require a clock", () => {
  for (const manualDays of [1, 3650]) assert.equal(updatedTimer({}, { manualDays }), undefined);
  for (const manualDays of [0, 1.5, 3651])
    assert.equal(updatedTimer({}, { manualDays }).error, "ScheduleChanged");
});
