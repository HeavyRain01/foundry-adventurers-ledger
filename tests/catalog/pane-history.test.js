import assert from "node:assert/strict";
import test from "node:test";
import { paneSessions } from "../../scripts/ui/workspace/pane-history-core.js";

const grid = { id: null };
const service = { id: "ferry" };
const empty = () => undefined;

test("a refresh preserves the card trail, a layout swap moves it and reopening starts fresh", () => {
  const history = paneSessions();
  history.layout(["catalog", "catalog~2"], empty);
  history.visit("catalog", grid);
  history.visit("catalog", service);
  history.visit("catalog", { ...service });
  history.layout(["catalog~2", "catalog"], empty);
  const session = history.sessions.get("catalog");
  assert.deepEqual(
    session.trail.map((entry) => entry.view),
    [grid],
  );
  assert.deepEqual(history.sessions.get("catalog~2").trail, []);
  history.assign(1, "compose");
  history.layout(["catalog~2", "compose"], empty);
  assert.deepEqual(
    session.trail.map((entry) => entry.view),
    [grid, service],
  );
  history.layout(["catalog~2"], empty);
  history.layout(["catalog~2", "compose"], empty);
  assert.deepEqual(history.sessions.get("compose").trail, []);
});
test("returning through Places breadcrumbs skips closed editors and descendants in that pane", () => {
  const history = paneSessions();
  history.layout(["places", "places~2"], empty);
  for (const key of ["places", "places~2"]) {
    for (const viewId of [null, "hall", "attachment", "variation", "editor:place:hall"])
      history.visit(key, { id: viewId });
  }
  const trail = (key) => history.sessions.get(key).trail.map((item) => item.view.id);
  history.visit("places~2", { id: "variation" });
  assert.deepEqual(trail("places~2"), [null, "hall", "attachment"]);
  history.visit("places~2", { id: "hall" });
  assert.deepEqual(trail("places~2"), [null]);
  assert.deepEqual(trail("places"), [null, "hall", "attachment", "variation"]);
});
