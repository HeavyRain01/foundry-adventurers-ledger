import assert from "node:assert/strict";
import test from "node:test";
import {
  cardLayout,
  paneActions,
} from "../../../scripts/ui/workspace/workspace-navigation-core.js";

test("card and page links use a free destination instance in the initiating pane", () => {
  const state = { layout: { columns: 3, panes: ["places", "catalog", "catalog~2"] } };
  let focus = 2;
  const actions = paneActions(
    state,
    (layout) => {
      state.layout = layout;
    },
    () => focus,
    (index) => {
      focus = index;
    },
  );
  const open = cardLayout(state, actions);

  assert.equal(
    open("places", "catalog", (key) => key === "catalog~3"),
    null,
  );
  assert.equal(
    open("places", "catalog", () => false),
    "catalog~3",
  );
  assert.equal(focus, 0);
  assert.deepEqual(state.layout.panes, ["catalog~3", "catalog", "catalog~2"]);
  assert.equal(actions.navigate("compose", undefined, undefined, "catalog"), "compose");
  assert.equal(focus, 1);
  assert.deepEqual(state.layout.panes, ["catalog~3", "compose", "catalog~2"]);
  assert.equal(actions.navigate("catalog"), "catalog");
});
