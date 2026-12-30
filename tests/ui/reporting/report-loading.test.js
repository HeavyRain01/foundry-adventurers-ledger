import assert from "node:assert/strict";
import { test } from "node:test";
import { loadReport } from "../../../scripts/ui/reporting/report-loading.js";

function reportTarget() {
  const classes = new Set();
  const attributes = new Map();
  const loading = { remove: () => attributes.delete("placeholder") };
  const template = { content: { firstElementChild: { cloneNode: () => loading } } };

  return {
    closest: () => ({ querySelector: () => template }),
    parentElement: {
      classList: { add: classes.add.bind(classes), remove: classes.delete.bind(classes) },
    },
    before: (element) => attributes.set("placeholder", element),
    setAttribute: attributes.set.bind(attributes),
    removeAttribute: attributes.delete.bind(attributes),
    attributes,
    classes,
  };
}

test("first report loads coalesce per pane and clear busy state even on failure", async (context) => {
  const history = reportTarget();
  const statistics = reportTarget();
  const failure = new Error("Cannot load history");

  globalThis.document = { hidden: true };
  context.after(() => {
    delete globalThis.document;
  });

  const pending = loadReport(history, () => Promise.reject(failure));
  const independent = loadReport(statistics, () => "totals");

  assert.equal(loadReport(history, assert.fail), pending);
  assert.equal(history.attributes.get("aria-busy"), "true");
  assert.ok(history.classes.has("invoices-report-loading-pane"));
  await assert.rejects(pending, failure);
  assert.equal(await independent, "totals");

  for (const pane of [history, statistics]) {
    assert.equal(pane.attributes.size, 0);
    assert.equal(pane.classes.size, 0);
  }

  assert.equal(await loadReport(history, () => "retry"), "retry");
  history.firstElementChild = {};
  assert.equal(
    loadReport(history, () => "refresh"),
    "refresh",
  );
});
