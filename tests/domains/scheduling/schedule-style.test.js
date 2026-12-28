import assert from "node:assert/strict";
import test from "node:test";
import { createScheduleService } from "../../../scripts/domains/scheduling/schedule-service.js";

test("the schedule save boundary rejects changes between manual, recurring and one-time styles", async () => {
  const repository = { isAuthority: () => true, locked: (_key, run) => run() };

  for (const [preset, timing] of [
    ["once", { mode: "repeat", preset: "daily" }],
    ["weekly", { mode: "once" }],
    ["once", { manualDays: 2 }],
    ["weekly", { manualDays: 2 }],
    [null, { mode: "repeat", preset: "daily" }],
    [null, { mode: "once" }],
  ]) {
    const record = { id: "schedule", quote: {}, timer: preset && { preset, due: 100 } };
    const records = { ...repository, get: async () => record };
    const management = createScheduleService({ repository: records, scheduleCalendar: () => null });

    assert.deepEqual(await management.save(record, {}, [], {}, timing, {}), {
      error: "ScheduleChanged",
    });
  }
});
