import test from "node:test";
import assert from "node:assert/strict";
import {
  defaultLayout,
  windowSettings,
  fittedBounds,
  startWorkspace,
  layoutNameError,
  reviseLayouts,
  matchesLayout,
} from "../../../scripts/ui/workspace/saved-layout-core.js";
import { playerWorkspace } from "../../../scripts/ui/workspace/player-ledger.js";

const frame = { fullScreen: false, sidebar: true, width: 1016, height: 650, left: 64, top: 72 };
const minimum = { width: 960, height: 600 };
const layout = { ...defaultLayout(false), frame };

test("a smaller viewport fits the window without replacing its saved bounds", () => {
  assert.deepEqual(fittedBounds(frame, { width: 800, height: 540 }, minimum), {
    width: 800,
    height: 540,
    left: 0,
    top: 0,
  });
  assert.deepEqual(fittedBounds(frame, { width: 1400, height: 850 }, minimum), {
    width: 1016,
    height: 650,
    left: 64,
    top: 72,
  });
  assert.deepEqual(windowSettings({ ...frame, left: Infinity }), {
    fullScreen: true,
    sidebar: true,
  });
  assert.equal(matchesLayout(layout, { ...layout, frame: { ...frame, left: 65 } }), false);
  assert.equal(matchesLayout(layout, { ...layout, widths: [2, 2, 1] }), true);
});

test("personal snapshots, startup choice and active workspace are independent", () => {
  const base = startWorkspace({ saved: [] }, false);

  assert.deepEqual(base.layout.panes.slice(0, 2), ["catalog", "compose"]);

  const saved = reviseLayouts(base, "save", "Market", layout);

  assert.equal(saved.startup, null);

  const preferred = reviseLayouts(saved, "startup", "Market");

  startWorkspace(preferred, false);
  preferred.layout.panes.reverse();
  assert.deepEqual(preferred.saved[0].layout, layout);

  const renamed = reviseLayouts(preferred, "rename", "Market", "Evening");

  assert.equal(renamed.startup, "Evening");
  assert.equal(renamed.selected, "Evening");

  const updated = reviseLayouts(renamed, "update", "Evening", renamed.layout);

  assert.deepEqual(updated.saved[0].layout, preferred.layout);

  const deleted = reviseLayouts(updated, "delete", "Evening");

  assert.deepEqual(deleted.layout, preferred.layout);
  assert.equal(deleted.startup, null);
  assert.deepEqual(startWorkspace(deleted, false).layout, base.layout);
});

test("player launch respects a named layout but an alert always opens one Pending pane", () => {
  const reports = {
    ...defaultLayout(true),
    panes: ["history", "statistics", "pending"],
    columns: 2,
  };
  const stored = { saved: [{ name: "Reports", layout: reports }], startup: "Reports" };

  globalThis.game = { user: { getFlag: () => stored } };
  try {
    assert.deepEqual(playerWorkspace().layout, reports);

    const alert = playerWorkspace("pending");

    assert.equal(alert.layout.columns, 1);
    assert.equal(alert.layout.panes[0], "pending");
    assert.deepEqual(playerWorkspace().layout, reports);
    stored.startup = "Missing";
    assert.deepEqual(playerWorkspace().layout, defaultLayout(true));
  } finally {
    delete globalThis.game;
  }
});

test("a new name cannot replace saved or built-in layouts", () => {
  const records = [{ name: "Market" }];

  assert.equal(layoutNameError(records, "   ", "Default"), "LayoutRequired");

  const reserved = "За замовчуванням";

  assert.equal(layoutNameError(records, " default ", reserved), "LayoutReserved");
  assert.equal(layoutNameError(records, "за замовчуванням", reserved), "LayoutReserved");
  assert.equal(layoutNameError(records, "market", "Default"), "LayoutDuplicate");
  assert.equal(layoutNameError(records, "Market", "Default", "Market"), undefined);
});
