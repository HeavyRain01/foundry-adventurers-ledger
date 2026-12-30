import assert from "node:assert/strict";
import test from "node:test";
import { replaceList } from "../../../scripts/ui/catalog/catalog-list-view.js";
import { serviceDeleteFocus } from "../../../scripts/ui/catalog/services/service-list-actions.js";

function servicePane(context) {
  const previous = globalThis.CSS;
  const focused = [];
  const pane = {
    isConnected: true,
    querySelector(selector) {
      if (selector === "[data-service-delete]:focus") return pane.active;
      assert.equal(selector, '[data-service-delete="courier"]');

      return pane.current;
    },
    replaceChildren(button) {
      pane.current.isConnected = false;
      pane.current = button;
    },
  };

  globalThis.CSS = { escape: String };
  context.after(() => {
    if (previous) globalThis.CSS = previous;
    else delete globalThis.CSS;
  });

  return { pane, focused };
}

function deleteButton({ pane, focused }) {
  return {
    dataset: { serviceDelete: "courier" },
    isConnected: true,
    closest: (selector) => (selector === "[data-manager-content]" ? pane : null),
    focus() {
      focused.push(this);
    },
  };
}

test("Cancel returns to the same service in the original pane after a list refresh", (context) => {
  const fixture = servicePane(context);
  const { pane, focused } = fixture;

  pane.current = deleteButton(fixture);

  const restore = serviceDeleteFocus(pane.current);

  pane.replaceChildren(deleteButton(fixture));
  restore();
  assert.deepEqual(focused, [pane.current]);
  pane.isConnected = false;
  restore();
  assert.equal(focused.length, 1);
});

test("a later refresh preserves Delete focus only when that action was active", (context) => {
  const fixture = servicePane(context);
  const { pane, focused } = fixture;

  pane.current = deleteButton(fixture);
  pane.active = pane.current;
  replaceList(pane, deleteButton(fixture))();
  assert.deepEqual(focused, [pane.current]);
  pane.active = null;
  assert.equal(replaceList(pane, deleteButton(fixture)), null);
});
