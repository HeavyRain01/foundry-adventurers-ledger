import assert from "node:assert/strict";
import test from "node:test";
import { inspectImports } from "../../tools/lint/import-graph.mjs";

const controller = "controllers/report.js";
const ui = "ui/report.js";
const service = "domains/reporting/report-service.js";
const adapter = "infrastructure/foundry/foundry-report.js";

function check(source, code) {
  return inspectImports(
    new Map([
      [controller, ""],
      [ui, ""],
      [service, ""],
      [adapter, ""],
      ["infrastructure/persistence/records.js", ""],
      ["infrastructure/systems/coins-core.js", ""],
      ["invoices/foundry-report.js", ""],
      ["domains/reporting/report-core.js", ""],
      [source, code],
    ]),
  );
}

test("runtime connects controllers to services, adapters and views", () => {
  assert.deepEqual(
    check(
      "runtime/report.js",
      `
    import "../controllers/report.js";
    import "../domains/reporting/report-service.js";
    import "../infrastructure/persistence/records.js";
    import "../infrastructure/foundry/foundry-report.js";
    import "../ui/report.js";`,
    ),
    [],
  );
  assert.deepEqual(check(controller, 'import "../domains/reporting/report-core.js";'), []);
});

test("controller boundaries hold for imports, re-exports and lazy imports", () => {
  for (const module of [service, ui, adapter]) {
    const imports = check(controller, 'import "../' + module + '";');

    assert.match(imports[0], /Controllers must receive/);

    const prefix = "../".repeat(module.split("/").length - 1);
    const exports = check(module, 'export * from "' + prefix + controller + '";');

    assert.match(exports[0], /Only runtime/);
  }
  assert.match(
    check("invoices/report-service.js", 'import("./foundry-report.js")')[0],
    /Foundry adapters/,
  );
});

test("domain services and rules cannot import infrastructure, including pure provider helpers", () => {
  const rule = "domains/reporting/report-core.js";

  assert.deepEqual(check(service, 'import "./report-core.js";'), []);
  assert.deepEqual(check(adapter, 'import "../../domains/reporting/report-core.js";'), []);
  assert.match(
    check(service, 'import "../../infrastructure/foundry/foundry-report.js";')[0],
    /Domains must receive infrastructure/,
  );
  assert.match(
    check(service, 'import("../../infrastructure/persistence/records.js")')[0],
    /Domains must receive infrastructure/,
  );
  assert.match(
    check(rule, 'export * from "../../infrastructure/systems/coins-core.js";')[0],
    /Domains must receive infrastructure/,
  );
  assert.match(
    check(controller, 'import "../infrastructure/systems/coins-core.js";')[0],
    /Controllers/,
  );
});
