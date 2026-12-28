import test from "node:test";
import assert from "node:assert/strict";
import { amountUnits, combineAmounts } from "../../../../scripts/core/amount.js";
import { denominations, spendable } from "../../../../scripts/core/denominations.js";
import { adjustedAmount } from "../../../../scripts/core/adjustments.js";
import { balancedAmounts } from "../../../../scripts/domains/transactions/shared/terms/party-balance-core.js";

test("Named coins define one exact grid and reject ambiguous or incompatible pieces", () => {
  const coins = [
    ["penny", 0.01],
    ["nickel", 0.05],
    ["dime", 0.1],
    ["quarter", 0.25],
    ["half", 0.5],
  ].map(([name, amount]) => ({ name, value: amount }));

  assert.deepEqual(denominations(coins), coins.slice().reverse());
  assert.equal(denominations([coins[3], coins[3]]), null);
  assert.equal(denominations([coins[1], { name: "NICKEL", value: 0.1 }]), null);
  assert.equal(denominations([{ name: "odd", value: 0.3 }]), null);
  assert.equal(denominations([coins[2], coins[3]]), null);
  assert.deepEqual(denominations([]), []);
});

test("Rounding, remainder distribution and spendable balances use the saved minimum", () => {
  assert.equal(amountUnits("1.25", 0.5), null);
  assert.equal(amountUnits(1.25, 0.25), 5);
  assert.equal(combineAmounts(1.25, 0.5, 0.25), 1.75);
  assert.equal(adjustedAmount(1, 0.5, [25]), 1.5);
  assert.equal(adjustedAmount(1, 0.25, [20]), 1.25);
  assert.equal(spendable(2.49, 0.5), 2);
  assert.deepEqual(balancedAmounts({ precision: 0.25 }, 10n, [10n, 10n]), [1.25, 1.25]);
  assert.deepEqual(balancedAmounts({ precision: 0.5 }, 5n, [5n, 5n]), [1.5, 1]);
  assert.equal(amountUnits(0.29, 2), 29);
});
