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

test("schedule hosts can mount the timing editor, which cannot import its hosts", () => {
  const block = "ui/scheduling/schedule-editor.js";
  const host = "ui/compose/transaction.js";
  const allowed = new Map([
    [host, 'import "../scheduling/schedule-editor.js";'],
    [block, ""],
  ]);

  assert.deepEqual(inspectImports(allowed), []);
  for (const source of [
    'import "../compose/transaction.js";',
    'export * from "../compose/transaction.js";',
    'import("../compose/transaction.js");',
  ]) {
    const rejected = new Map([
      [host, ""],
      [block, source],
    ]);

    assert.match(inspectImports(rejected)[0], /schedule editor/);
  }
});

test("series summaries can use pure rules and cannot read records through an adapter", () => {
  const summary = "domains/scheduling/series-summary.js";

  assert.deepEqual(check(summary, 'import "../../domains/reporting/report-core.js";'), []);
  assert.match(check(summary, 'import("../../invoices/foundry-report.js");')[0], /Pure modules/);
  assert.match(
    check(summary, 'export * from "../../infrastructure/persistence/records.js";')[0],
    /Domains must receive/,
  );
});

test("History receives services through runtime and reporting cannot call issuance adapters", () => {
  const view = "ui/history/history.js";
  const history = "domains/reporting/history/history-service.js";
  const rule = "domains/reporting/history/history-core.js";
  const command = "domains/transactions/issuance/history-retry-service.js";
  const sources = new Map([
    [view, 'import "../../domains/reporting/history/history-core.js";'],
    [history, 'import "./history-core.js";'],
    [rule, ""],
    [command, ""],
    [
      "runtime/history-runtime.js",
      'import "../domains/transactions/issuance/history-retry-service.js";',
    ],
  ]);

  assert.deepEqual(inspectImports(sources), []);
  sources.set(view, 'export * from "../../domains/reporting/history/history-service.js";');
  assert.match(inspectImports(sources)[0], /History views/);
  sources.set(view, "");
  sources.set(
    history,
    'import("../../../domains/transactions/issuance/history-retry-service.js");',
  );
  assert.match(inspectImports(sources)[0], /Reporting must receive/);
});

test("Notifications views receive commands and domain services cannot reach transaction writes", () => {
  const view = "ui/notifications/reminder-form.js";
  const service = "domains/notifications/reminder-service.js";
  const rule = "domains/notifications/reminder-core.js";
  const command = "domains/transactions/invoices/record-reminder-service.js";
  const sources = new Map([
    [view, 'import "../../domains/notifications/reminder-core.js";'],
    [service, 'import "./reminder-core.js";'],
    [rule, ""],
    [command, ""],
    [
      "runtime/notifications-runtime.js",
      'import "../domains/transactions/invoices/record-reminder-service.js";',
    ],
  ]);

  assert.deepEqual(inspectImports(sources), []);
  for (const load of [
    (path) => 'import "' + path + '";',
    (path) => 'export * from "' + path + '";',
    (path) => 'import("' + path + '");',
  ]) {
    sources.set(view, load("../../" + service));
    assert.match(inspectImports(sources)[0], /Notification views/);
    sources.set(view, "");
    sources.set(service, load("../../" + command));
    assert.match(inspectImports(sources)[0], /Notifications must receive commands/);
    sources.set(service, "");
  }
});
