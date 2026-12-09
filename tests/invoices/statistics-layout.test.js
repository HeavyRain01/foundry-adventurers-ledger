import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultReportLayout,
  directionalLayout,
  moveReportPanel,
  readReportLayout,
  reportRows,
} from "../../scripts/ui/statistics-layout-core.js";
test("Statistics restores usable defaults for older or malformed user preferences", () => {
  const defaults = defaultReportLayout();
  for (const saved of [
    undefined,
    [],
    [...defaults.slice(1), defaults[1]],
    [null, ...defaults.slice(1)],
    defaults.map((panel) => ({ ...panel, weight: 0 })),
  ])
    assert.deepEqual(readReportLayout(saved), defaults);
  const draft = readReportLayout(defaults);
  draft[0].half = true;
  assert.equal(defaults[0].half, false);
});
test("moving a panel shifts intervening panels and pairs only adjacent half-width panels", () => {
  const draft = defaultReportLayout();
  moveReportPanel(draft, 3, 1);
  const ids = () => reportRows(draft).map((row) => row.map((panel) => panel.id));
  assert.deepEqual(ids(), [["totals"], ["share"], ["timeline"], ["breakdown"]]);
  draft[2].half = true;
  assert.deepEqual(ids(), [["totals"], ["share", "timeline"], ["breakdown"]]);
  moveReportPanel(draft, 0, -1);
  assert.equal(draft[0].id, "totals");
});

test("panel directions follow visible rows and single-column edges", () => {
  const layout = defaultReportLayout();
  const move = (panel, direction, stacked = false) =>
    directionalLayout(layout, panel, direction, stacked)?.map((item) => item.id);
  assert.equal(move("totals", "up"), undefined);
  assert.equal(move("breakdown", "left"), undefined);
  assert.equal(move("share", "down"), undefined);
  assert.equal(move("share", "left", true), undefined);
  assert.deepEqual(move("share", "left"), ["totals", "timeline", "share", "breakdown"]);
  assert.deepEqual(move("share", "up", true), ["totals", "timeline", "share", "breakdown"]);
  assert.deepEqual(move("timeline", "down"), ["totals", "breakdown", "share", "timeline"]);
  assert.deepEqual(move("share", "up"), ["totals", "share", "timeline", "breakdown"]);
});
