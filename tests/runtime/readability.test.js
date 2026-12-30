import assert from "node:assert/strict";
import test from "node:test";
import { ESLint } from "eslint";

const eslint = new ESLint({ fix: true });

test("spacing separates declaration groups, logic, returns and functions", async () => {
  const filePath = "scripts/domains/reporting/statistics/statistics-core.js";
  const spaced = `export function total(amount) {
  const scale = 2;
  let adjusted = amount * scale;

  if (!amount) return 0;
  adjusted += 1;

  const rounded = Math.round(adjusted);

  return rounded;
}

export function zero() { return 0; }
`;
  const [fixed] = await eslint.lintText(spaced.replaceAll("\n\n", "\n"), { filePath });

  assert.deepEqual(fixed.messages, []);
  assert.equal(fixed.output, spaced);
});

test("a lone return and consecutive guards need no extra padding", async () => {
  const source = `function amount(input) {
  return Number(input);
}

export function allowed(input) {
  if (!input) return false;
  if (input.disabled) return false;

  return amount(input.quantity) > 0;
}
`;
  const [checked] = await eslint.lintText(source, {
    filePath: "scripts/controllers/statistics-controller.js",
  });

  assert.deepEqual(checked.messages, []);
  assert.equal(checked.output, undefined);
});

test("Scheduling runtime, views and their tests enforce statement spacing", async () => {
  for (const filePath of [
    "scripts/runtime/scheduling-runtime.js",
    "scripts/ui/scheduling/schedules.js",
    "scripts/ui/shared/shared-window.js",
    "tests/domains/scheduling/schedule-service.test.js",
    "tests/integration/scheduling/schedule-recovery.spec.js",
  ]) {
    const [checked] = await eslint.lintText(
      "export function clock(){\n  const now=0;\n  return now;\n}\n",
      { filePath },
    );

    assert.match(checked.output, /now=0;\n\n {2}return now;/);
  }
});

test("History runtime, views and their tests enforce statement spacing", async () => {
  for (const filePath of [
    "scripts/runtime/history-runtime.js",
    "scripts/controllers/history-controller.js",
    "scripts/infrastructure/foundry/foundry-history-roster.js",
    "scripts/ui/history/shared-history-detail.js",
    "tests/domains/reporting/history/history-service.test.js",
    "tests/integration/history/history-refresh.spec.js",
  ]) {
    const [checked] = await eslint.lintText(
      "export function entries(){\n  const rows=[];\n  return rows;\n}\n",
      { filePath },
    );

    assert.match(checked.output, /rows=\[\];\n\n {2}return rows;/);
  }
});

test("Notifications runtime, views, adapters and tests enforce statement spacing", async () => {
  for (const filePath of [
    "scripts/runtime/notifications-runtime.js",
    "scripts/infrastructure/persistence/notification-receipts.js",
    "scripts/controllers/reminder-controller.js",
    "scripts/ui/notifications/reminder-form.js",
    "tests/domains/notifications/arrival.test.js",
    "tests/integration/notifications/notification-receipts.spec.js",
  ]) {
    const [checked] = await eslint.lintText(
      "export function notices(){\n  const rows=[];\n  return rows;\n}\n",
      { filePath },
    );

    assert.match(checked.output, /rows=\[\];\n\n {2}return rows;/);
  }
});

test("Transactions enforce spacing across the response workflow", async () => {
  for (const filePath of [
    "scripts/runtime/invoices/invoice-responses.js",
    "scripts/controllers/invoice-response-controller.js",
    "scripts/domains/transactions/invoices/invoice-service.js",
    "scripts/ui/individual/invoice-response.js",
    "tests/domains/transactions/settlement/loot.test.js",
    "tests/integration/payments/payment-recovery.spec.js",
  ]) {
    const [checked] = await eslint.lintText(
      "export function records(){\n  const rows=[];\n  return rows;\n}\n",
      { filePath },
    );

    assert.match(checked.output, /rows=\[\];\n\n {2}return rows;/);
  }
});

test("Currencies runtime, views, rules, providers and fixtures enforce spacing", async () => {
  for (const filePath of [
    "scripts/runtime/currencies-runtime.js",
    "scripts/ui/currencies/currency-editor.js",
    "scripts/domains/currencies/wallets/wallet-core.js",
    "tests/infrastructure/systems/currencies/currency-defaults.test.js",
    "tests/integration/currencies/coin-preview.spec.js",
    "scripts/controllers/currencies-controller.js",
    "scripts/infrastructure/systems/currencies/currency-system.js",
  ]) {
    const [checked] = await eslint.lintText(
      "export function rates(){\n  const rows=[];\n  return rows;\n}\n",
      { filePath },
    );

    assert.match(checked.output, /rows=\[\];\n\n {2}return rows;/);
  }
});
