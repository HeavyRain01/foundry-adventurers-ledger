import assert from "node:assert/strict";
import test from "node:test";
import { scheduleRows } from "../../../scripts/ui/scheduling/schedule-list-core.js";

test("the schedule grid retains actor choices while filtering active, cancelled and past issues", () => {
  const quote = { actorId: "A" };
  const once = { preset: "once", due: null };
  const records = [
    { id: "done", quote, timer: once },
    { id: "cancelled", quote, timer: once, cancelled: true },
    { id: "manual", quote, days: 2 },
    { id: "ended", quote, timer: { preset: "daily", due: null } },
    {
      id: "shared",
      quote,
      recipients: [quote, { actorId: "B" }],
      timer: { preset: "once", due: 42 },
    },
  ];
  const select = (status, type = "all", actorId = "") =>
    scheduleRows(records, { status, type, actorId });
  const names = (selection) => selection.visible.map((row) => row.id);

  assert.deepEqual(names(select("active")), ["manual", "shared"]);
  assert.deepEqual(names(select("cancelled", "once")), ["cancelled"]);
  assert.deepEqual(names(select("completed")), ["ended"]);
  assert.deepEqual(names(select("all", "recurring")), ["manual", "ended"]);
  assert.deepEqual(names(select("all", "all", "B")), ["shared"]);
  assert.equal(select("active", "recurring", "B").rosters.length, 4);
  assert.equal(select("all", "all", "missing").hasSchedules, true);
});
