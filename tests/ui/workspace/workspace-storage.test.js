import assert from "node:assert/strict";
import test from "node:test";
import { storedWorkspace } from "../../../scripts/ui/workspace/workspace-storage.js";

test("retired batch panes migrate in current and named GM layouts", () => {
  const layout = {
    columns: 2,
    panes: ["places", "batches", "catalog"],
    widths: [75, 50, 50],
    collapsed: false,
  };
  const saved = { ...layout, panes: ["history", "batches", "catalog"] };
  const stored = { layout, selected: "Market", saved: [{ name: "Market", layout: saved }] };

  globalThis.game = { user: { getFlag: () => stored } };
  try {
    const migrated = storedWorkspace(["compose", "history", "places", "catalog"]);

    assert.deepEqual(migrated.layout, { ...layout, panes: ["places", "history", "catalog"] });
    assert.deepEqual(migrated.saved, [
      { name: "Market", layout: { ...saved, panes: ["history", "compose", "catalog"] } },
    ]);
    assert.equal(migrated.selected, "Market");
    assert.equal(layout.panes[1], "batches");
  } finally {
    delete globalThis.game;
  }
});

test("retired Configuration panes preserve current and named layouts with existing Currencies", () => {
  const layout = {
    columns: 3,
    panes: ["configuration~2", "currencies", "configuration"],
    widths: [1, 2, 3],
    collapsed: false,
  };

  globalThis.game = {
    user: { getFlag: () => ({ layout, saved: [{ name: "Setup", layout }], selected: "Setup" }) },
  };
  try {
    const state = storedWorkspace(["compose", "currencies", "history"]);

    assert.deepEqual(state.layout, {
      ...layout,
      panes: ["currencies~2", "currencies", "currencies~3"],
    });
    assert.deepEqual(state.saved[0].layout, state.layout);
    assert.equal(state.selected, "Setup");
  } finally {
    delete globalThis.game;
  }
});

test("player layouts retain focused Statistics and saved column proportions", () => {
  const panes = ["history", "statistics", "pending"];
  const layout = { columns: 1, active: "statistics", panes: panes.slice(0, 2), widths: [2, 1] };
  const saved = [{ name: "Reports", layout: { ...layout, columns: 2 } }];

  globalThis.game = { user: { getFlag: () => ({ layout, saved, selected: "Reports" }) } };
  try {
    const state = storedWorkspace(
      panes,
      { columns: 2, panes, widths: [1, 1, 1], collapsed: false },
      "playerWorkspaceLayouts",
    );

    assert.deepEqual(state.layout.panes, ["statistics", "history", "pending"]);
    assert.equal(state.layout.columns, 1);
    assert.deepEqual(state.saved[0].layout.panes, panes);
    assert.deepEqual(state.saved[0].layout.widths, [2, 1, 1.5]);
    assert.equal(state.selected, "Reports");
  } finally {
    delete globalThis.game;
  }
});
