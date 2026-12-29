import assert from "node:assert/strict";
import { test } from "node:test";
import { amountUnits } from "../../../../scripts/core/amount.js";
import { collectPrice } from "../../../../scripts/domains/currencies/tenders/tender-core.js";
import { planPayment } from "../../../../scripts/domains/transactions/settlement/payment-core.js";
import { planFulfillment } from "../../../../scripts/domains/transactions/settlement/reward-core.js";
import { chargeProgress } from "../../../../scripts/domains/transactions/settlement/contribution-core.js";
import { addReportedAmount } from "../../../../scripts/core/amount.js";
import {
  convertMovements,
  formatQuantity,
} from "../../../../scripts/domains/currencies/conversion/reporting-rates-core.js";
import { resolveQuoteSelections } from "../../../../scripts/domains/catalog/catalog-terms-core.js";

const crown = { kind: "actor", path: "system.currency.crown", label: "Crown", precision: 2 };

test("two-decimal terms retain exact cents across aggregation, partial settlement and rewards", () => {
  const line = collectPrice(
    [0.1, 0.2].map((amount) => ({ tenderId: "crown", amount })),
    new Map([["crown", crown]]),
  )[0];

  assert.equal(line.amount, 0.3);

  const state = { actorSource: { system: { currency: { crown: 1.1 } } }, inventory: [] };
  const charge = planPayment(state, [line]);

  assert.equal(charge.steps[0].after, 0.8);

  const fulfillment = planFulfillment(state, charge, [{ ...line, amount: 0.29 }], () => "", true);

  assert.equal(fulfillment.steps[1].after, 1.09);

  const invoice = {
    snapshot: { version: 8, rewardRelease: "onFulfillment", lines: [line] },
    contributions: [{ amounts: [0.1] }],
  };

  assert.equal(chargeProgress(invoice)[0].remaining, 0.2);
  assert.equal(
    [invoice, invoice].reduce(
      (sum, row) => addReportedAmount(sum, chargeProgress(row)[0].remaining),
      0n,
    ),
    "0.4",
  );
});
test("whole-unit charges can spend a whole unit from an opted-out Witcher balance", () => {
  const state = {
    actorSource: { system: { currency: { crown: 1.25 } } },
    inventory: [],
    balancePrecision: () => 2,
  };
  const line = { ...crown, precision: 0, amount: 1 };

  assert.equal(planPayment(state, [line]).steps[0].after, 0.25);
  assert.equal(planPayment(state, [{ ...line, amount: 0.25 }]).status, "invalidCurrency");
});
test("currency input precision and resolved Service parameters use the destination currency", () => {
  for (const qty of ["0.001", "1.256", "1e4", "9".repeat(30), "90071992547409.91"])
    assert.equal(amountUnits(qty, 2), null);
  assert.equal(amountUnits("0.29", 2), 29);

  const terms = { price: [{ tender: "crown", parameter: "amount" }] };
  const tenders = new Map([["crown", { id: "wallet", precision: 2 }]]);

  assert.deepEqual(resolveQuoteSelections(terms, { amount: 0.29 }, tenders).selections, [
    { tenderId: "wallet", amount: 0.29 },
  ]);
  assert.equal(
    resolveQuoteSelections(terms, { amount: 0.291 }, tenders).error,
    "CatalogInvalidFraction",
  );
  tenders.set("crown", { id: "wallet", precision: 0 });
  assert.equal(
    resolveQuoteSelections(terms, { amount: 0.29 }, tenders).error,
    "CatalogInvalidQuantity",
  );
});
test("statistics reconcile fractional movements alongside legacy whole units", () => {
  const report = convertMovements(
    [{ quantity: 29n, quantityScale: 100n }, { quantity: 2n }],
    [],
    null,
  );

  assert.equal(
    formatQuantity(report.rows[0].quantity + report.rows[1].quantity, report.scale, "en"),
    "2.29",
  );
});
