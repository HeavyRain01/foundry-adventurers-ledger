import assert from "node:assert/strict";
import test from "node:test";
import { cardLayout } from "../../../scripts/ui/workspace/workspace-navigation-core.js";
import { cardDestination } from "../../../scripts/ui/catalog/catalog-navigation.js";

test("links replace the initiating pane even with another Services pane open", () => {
  const layout = { columns: 2, panes: ["places", "categories", "catalog"] };
  const actions = [];
  const activate = cardLayout(
    { layout },
    {
      assign: (index, pane) => actions.push(["assign", index, pane]),
      focus: (index) => actions.push(["focus", index]),
    },
  );
  const follow = () => activate("categories", "catalog", () => false);

  assert.equal(follow(), "catalog");
  assert.deepEqual(actions.shift(), ["assign", 1, "catalog"]);
  assert.deepEqual(actions.splice(0), [["focus", 1]]);
  layout.panes[0] = "catalog~2";
  assert.equal(follow(), "catalog");
  assert.deepEqual(actions.splice(0), [
    ["assign", 1, "catalog"],
    ["focus", 1],
  ]);
  assert.equal(
    activate("categories", "catalog", () => true),
    null,
  );
  assert.deepEqual(actions, []);
});

test("Place overrides stay in Places", () => {
  for (const kind of ["place", "attachment", "placeVariant"])
    assert.equal(cardDestination(kind), "places");
});
