import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultReportLayout,
  directionalLayout,
  moveReportPanel,
  readReportLayout,
  reportRows,
} from "../../../scripts/ui/statistics/layout/statistics-layout-core.js";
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
  assert.deepEqual(move("share", "down"), ["totals", "timeline", "breakdown", "share"]);
  assert.equal(move("share", "left", true), undefined);
  assert.deepEqual(move("share", "left"), ["totals", "timeline", "share", "breakdown"]);
  assert.deepEqual(move("share", "up", true), ["totals", "timeline", "share", "breakdown"]);
  assert.deepEqual(move("timeline", "down"), ["totals", "breakdown", "share", "timeline"]);
  assert.deepEqual(move("share", "up"), ["totals", "share", "timeline", "breakdown"]);
});

test("half-width panels can occupy two, three or four saved rows and rejoin", () => {
  const layout = defaultReportLayout().map((panel) => ({ ...panel, half: true }));
  const ids = (draft) => reportRows(draft).map((row) => row.map((panel) => panel.id));
  const three = directionalLayout(layout, "share", "down", false);

  assert.deepEqual(ids(three), [["totals", "timeline"], ["breakdown"], ["share"]]);

  const four = readReportLayout(directionalLayout(three, "timeline", "down", false));

  assert.deepEqual(ids(four), [["totals"], ["timeline"], ["breakdown"], ["share"]]);
  assert.equal(directionalLayout(four, "share", "down", false), null);

  const merged = directionalLayout(four, "timeline", "up", false);

  assert.deepEqual(ids(merged), ids(three));
  assert.deepEqual(ids(directionalLayout(merged, "share", "up", false)), ids(layout));
  assert.deepEqual(ids(directionalLayout(four, "timeline", "down", true)), [
    ["totals"],
    ["breakdown"],
    ["timeline"],
    ["share"],
  ]);
  assert.deepEqual(ids(directionalLayout(layout, "breakdown", "down", false)), [
    ["totals", "timeline"],
    ["share"],
    ["breakdown"],
  ]);
});

test("every combination of panel widths can use all four rows without resizing", () => {
  for (let mask = 0; mask < 16; mask++) {
    let draft = defaultReportLayout().map((panel, index) => ({
      ...panel,
      half: Boolean(mask & (1 << index)),
    }));
    const original = structuredClone(draft);

    for (let i = 0; i < 2; i++) {
      const pair = reportRows(draft).find((row) => row.length === 2);

      if (!pair) break;
      draft = directionalLayout(draft, pair[1].id, "down", false);
    }

    const saved = readReportLayout(draft);

    assert.equal(reportRows(saved).length, 4);
    assert.deepEqual(
      saved.map(({ id: panelId, half, weight }) => ({ id: panelId, half, weight })),
      original,
    );
  }
});
