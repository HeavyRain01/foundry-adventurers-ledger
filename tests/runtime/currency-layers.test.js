import assert from "node:assert/strict";
import test from "node:test";
import { inspectImports } from "../../tools/lint/import-graph.mjs";

const view = "ui/currencies/currency-picker.js";
const service = "domains/currencies/currency-service.js";
const rules = "domains/currencies/tenders/tender-core.js";
const adapter = "infrastructure/foundry/currency-setting.js";
const provider = "infrastructure/systems/currencies/currency-system.js";

function inspect(from, to, statement) {
  const prefix = "../".repeat(from.split("/").length - 1);

  return inspectImports(
    new Map([
      [from, statement(prefix + to)],
      [to, ""],
    ]),
  );
}

for (const [name, load] of [
  ["static import", (url) => 'import "' + url + '";'],
  ["re-export", (url) => 'export * from "' + url + '";'],
  ["lazy import", (url) => 'import("' + url + '");'],
]) {
  test("Currency hosts, rules and providers remain one-way through " + name, () => {
    assert.deepEqual(inspect("ui/workspace/manager.js", view, load), []);
    assert.deepEqual(inspect(view, rules, load), []);
    assert.deepEqual(inspect(service, rules, load), []);
    assert.deepEqual(inspect(adapter, provider, load), []);
    for (const host of [
      "ui/workspace/manager.js",
      "ui/individual/recipient-invoice.js",
      "ui/catalog/catalog-editor-context.js",
    ])
      assert.match(inspect(view, host, load)[0], /cannot import their hosts/);
    for (const forbidden of [provider, service])
      assert.match(inspect(view, forbidden, load)[0], /Currency views/);
    for (const forbidden of [adapter, provider, "domains/transactions/quotes/quote-exchange.js"])
      assert.match(inspect(rules, forbidden, load)[0], /Currencies must receive/);
    assert.match(inspect(service, adapter, load)[0], /Currencies must receive/);
  });
}
