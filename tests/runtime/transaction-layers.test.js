import assert from "node:assert/strict";
import test from "node:test";
import { inspectImports } from "../../tools/lint/import-graph.mjs";

const preparation = "domains/transactions/quotes/catalog-service.js";
const formatting = "infrastructure/foundry/quotes/table-description.js";
const view = "ui/individual/invoice-response.js";
const service = "domains/transactions/invoices/invoice-service.js";
const quote = "domains/transactions/quotes/quote-exchange.js";
const rule = "domains/transactions/invoices/invoice-core.js";
const history = "domains/reporting/history/history-service.js";

for (const [kind, load] of [
  ["static import", (url) => 'import "' + url + '";'],
  ["re-export", (url) => 'export * from "' + url + '";'],
  ["lazy import", (url) => 'import("' + url + '");'],
]) {
  test("transaction boundaries hold through " + kind, () => {
    function inspect(source, target) {
      const path = "../".repeat(source.split("/").length - 1) + target;

      return inspectImports(
        new Map([
          [source, load(path)],
          [target, ""],
        ]),
      );
    }

    const preview = "domains/transactions/shared/terms/shared-preview-core.js";
    const rolls = "domains/transactions/shared/shared-roll-service.js";

    assert.deepEqual(inspect("runtime/catalog-runtime.js", preparation), []);
    assert.match(inspect(preparation, formatting)[0], /infrastructure/);
    assert.deepEqual(inspect("ui/shared/shared-review.js", preview), []);
    assert.deepEqual(inspect("runtime/shared/shared-runtime.js", rolls), []);
    assert.match(inspect("ui/shared/shared-review.js", rolls)[0], /Shared transaction/);
    assert.match(
      inspect(preview, "infrastructure/foundry/client-messages.js")[0],
      /infrastructure/,
    );
    for (const source of [view, history, service]) assert.deepEqual(inspect(source, rule), []);
    assert.deepEqual(inspect("runtime/invoice-runtime.js", service), []);
    assert.match(inspect(service, "invoices/payment-lock.js")[0], /legacy invoice/);
    assert.match(inspect(quote, "infrastructure/foundry/currency-setting.js")[0], /infrastructure/);
    for (const command of [service, quote]) {
      assert.match(inspect(view, command)[0], /Individual invoice views/);
      assert.match(inspect(history, command)[0], /Reporting must receive/);
    }
  });
}
