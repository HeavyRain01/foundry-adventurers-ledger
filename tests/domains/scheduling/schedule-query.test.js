import test from "node:test";
import assert from "node:assert/strict";
import { seriesSummaries } from "../../../scripts/domains/scheduling/series-summary.js";
import { createScheduleQuery } from "../../../scripts/domains/scheduling/schedule-query-service.js";
import {
  PRESET,
  SCHEDULE_MODE,
} from "../../../scripts/domains/scheduling/schedule-options-core.js";

test("saved scheduling modes and preset order match existing controls", () => {
  assert.deepEqual(Object.values(SCHEDULE_MODE), ["now", "once", "repeat"]);
  assert.deepEqual(Object.values(PRESET), [
    "hourly",
    "daily",
    "weekdays",
    "weekly",
    "monthly",
    "monthStart",
    "monthEnd",
    "custom",
  ]);
  assert.ok(Object.isFrozen(PRESET));
});

test("the public projection exposes saved series fields without quote or notice contents", () => {
  const quote = { actorId: "A", actorName: "Ada", recipientId: "R", recipientName: "Ren" };
  const record = {
    id: "S",
    name: "Stable",
    days: 7,
    trigger: null,
    quote: { ...quote, description: "private" },
    recipients: [quote],
    notices: ["private"],
    revisions: [],
  };
  const summary = { id: "S", name: "Stable", days: 7, trigger: null, ...quote };
  const fields = {
    timer: { due: 0 },
    cancelled: true,
    recipients: [quote, { ...quote, actorId: "B" }],
  };

  assert.deepEqual(seriesSummaries([record, { ...record, ...fields }]), [
    summary,
    { ...summary, ...fields },
  ]);
});

test("the grid checks GM identity before reading, between reads and before presentation", async () => {
  let viewer;
  const repository = {
    isGM: () => !!viewer,
    currentUserId: () => viewer,
    list: assert.fail,
  };
  const query = createScheduleQuery(repository, assert.fail, assert.fail);

  assert.equal(await query.load(), null);
  viewer = "gm";
  repository.list = () => {
    viewer = "other";

    return [];
  };
  assert.equal(await query.load(), null);
});

test("the grid lists each timed shared quote once and reads history only for detail", async () => {
  let gm = true;
  const repository = { isGM: () => gm, currentUserId: () => "gm", list: () => [{ id: "A" }] };
  const shared = { id: "B", timer: { due: 50 }, snapshot: { title: "Dinner" }, shares: [{}, {}] };
  const query = createScheduleQuery(
    repository,
    () => [shared, { id: "C" }],
    () => ["issued"],
  );
  const grid = await query.load();

  assert.deepEqual(
    grid.records.map((row) => row.id),
    ["A", "B"],
  );
  assert.equal(grid.records[1].shared, shared);
  assert.deepEqual(grid.invoices, []);
  assert.deepEqual((await query.load("A")).invoices, ["issued"]);
  assert.deepEqual((await query.load("A", false)).invoices, []);
  gm = false;
  assert.equal(grid.current(), false);
});
