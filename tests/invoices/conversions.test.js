import test from "node:test";
import assert from "node:assert/strict";
import { amountUnits, combineAmounts } from "../../scripts/core/amount.js";
import { denominations, spendable } from "../../scripts/core/denominations.js";
import { adjustedAmount } from "../../scripts/core/adjustments.js";
import { balancedAmounts } from "../../scripts/invoices/party-balance-core.js";
import { exchangeTable, paymentMix } from "../../scripts/invoices/exchange-core.js";
import { poolTerms, coinBreakdown } from "../../scripts/invoices/exchange-terms-core.js";
import { canPay, paymentIntent, planWallet } from "../../scripts/invoices/wallet-core.js";
import { planActorShare } from "../../scripts/invoices/shared-settlement-core.js";
import { tenderKey } from "../../scripts/invoices/tender-core.js";

function coin(label, rate, precision = 0) {
  return {
    kind: "actor",
    unit: "currency",
    path: "system.currency." + label,
    label,
    precision,
    rate,
  };
}
const gold = coin("gp", "1");
const silver = coin("sp", "1/10");
const copper = coin("cp", "0.01");
const exchange = JSON.parse(JSON.stringify(exchangeTable([silver, gold, copper], true)));
const fare = [
  { ...gold, amount: 2 },
  { ...silver, amount: 5 },
];
const wallet = (gp, sp = 0, cp = 0) => ({
  actorSource: { system: { currency: { gp, sp, cp } } },
  inventory: [],
});
const pieces = (lines) => lines.map(({ label, amount }) => [label, amount]);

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

test("Shared charges and rewards use the coarsest fair unit and retain the original total", () => {
  const lines = [{ ...gold, amount: 5 }];
  const quote = { exchange, lines, rewards: lines };
  const pooled = poolTerms(quote, 2);
  for (const line of [...pooled.lines, ...pooled.rewards]) {
    assert.deepEqual(line.quoted, lines);
    assert.equal(line.amount, 50);
    assert.deepEqual(pieces(coinBreakdown(exchange, line, 25)), [
      ["gp", 2],
      ["sp", 5],
    ]);
  }
  assert.deepEqual(pieces(poolTerms(quote, 3).lines), [["cp", 500]]);
  assert.equal(poolTerms(quote, 5).lines, lines);
  assert.equal(poolTerms({ lines, rewards: [] }, 2).lines, lines);
  assert.deepEqual(balancedAmounts(gold, 5n, [5n, 5n]), [3, 2]);
});

test("A quote allows only the configured denominations and combines unlike coin values", () => {
  const crown = coin("crown", "1", 0.5);
  const floren = coin("floren", "3", 0.25);
  const market = exchangeTable([crown, floren], true);
  const state = {
    actorSource: { system: { currency: { crown: 0.25, floren: 1 } } },
    balancePrecision: () => 2,
  };
  const price = [{ ...crown, amount: 2.5 }];
  const mix = paymentMix(market, price, state);
  assert.deepEqual(pieces(mix.paid), [["floren", 1]]);
  assert.deepEqual(pieces(mix.back), [["crown", 0.5]]);
  const plan = planWallet(state, price, [], { exchange: market });
  assert.deepEqual(
    plan.steps.map((step) => step.after),
    [0, 0.75],
  );
});

test("Players may pay exactly or explicitly choose a larger coin with change", () => {
  const state = wallet(3, 5);
  const exact = paymentMix(exchange, fare, state);
  assert.deepEqual(pieces(exact.paid), [
    ["gp", 2],
    ["sp", 5],
  ]);
  assert.deepEqual(exact.back, []);
  const only = tenderKey(gold);
  const mix = paymentMix(exchange, fare, state, only);
  const intent = paymentIntent(mix, only);
  assert.deepEqual(pieces(mix.paid), [["gp", 3]]);
  assert.deepEqual(pieces(mix.back), [["sp", 5]]);
  assert.equal(canPay(state, fare, exchange, intent), true);
  assert.equal(canPay(wallet(2, 5), fare, exchange, intent), false);
  const stale = paymentIntent(exact);
  assert.equal(
    planWallet(wallet(3), fare, [], { exchange, intent: stale }).status,
    "invalidContribution",
  );
});

test("No change and insufficient value both block the write before settlement", () => {
  const exact = { ...exchange, change: false };
  assert.equal(planWallet(wallet(3), fare, [], { exchange: exact }).status, "invalidCurrency");
  assert.equal(planWallet(wallet(2, 4, 9), fare, [], { exchange }).status, "insufficient");
  assert.equal(canPay(wallet(2, 4, 10), fare, exact), true);
  assert.equal(canPay(wallet(3), fare), false);
  assert.equal(canPay(wallet(3), fare, exchange), true);
});

test("Settlement accounts for each charge once and excludes change from reward totals", () => {
  const lines = [{ ...gold, amount: 5 }];
  const price = poolTerms({ exchange, lines, rewards: [] }, 2);
  const reward = poolTerms({ exchange, lines: [], rewards: lines }, 2);
  const share = { amounts: [25], actorId: "Cora" };
  const payment = planActorShare(share, price, wallet(3));
  assert.deepEqual(
    payment.steps.map((step) => step.after),
    [0, 5],
  );
  assert.deepEqual(
    payment.steps.flatMap((step) => step.allocations ?? []),
    [{ index: 0, amount: 25 }],
  );
  const grant = planActorShare(share, reward, wallet(3));
  assert.deepEqual(
    grant.steps.map((step) => step.after),
    [5, 5],
  );
  assert.deepEqual(
    grant.steps.flatMap((step) => step.allocations ?? []),
    [{ index: 0, amount: 25 }],
  );
});

test("Non-divisible rates skip impossible change and large wallets avoid redundant combinations", () => {
  const market = exchangeTable([coin("gp", "5"), coin("sp", "3")], true);
  const price = [{ ...silver, amount: 1 }];
  const mix = paymentMix(market, price, wallet(3));
  assert.deepEqual(pieces(mix.paid), [["gp", 3]]);
  assert.deepEqual(pieces(mix.back), [["sp", 4]]);
  const large = paymentMix(exchange, [{ ...copper, amount: 50000005 }], wallet(1000000, 10000000));
  assert.deepEqual(pieces(large.back), [["cp", 5]]);
});

function stackCoins() {
  return [
    ["gp", "1"],
    ["sp", "1/10"],
  ].map(([label, rate]) => ({
    kind: "item",
    unit: "currency",
    match: { type: "pf2eCoin", value: label },
    sourceId: "Item." + label,
    label,
    rate,
    path: "system.quantity",
    precision: 0,
  }));
}

test("Converted PF2e payment creates the returned stack from the captured silver source", () => {
  const coins = stackCoins();
  const market = exchangeTable(coins, true);
  market.grants = coins.map(({ label, path, sourceId }) => ({
    label,
    path,
    sourceId,
    kind: "currency",
    documentType: "Item",
    data: { type: "treasure" },
  }));
  const state = { inventory: [{ id: "stack", coin: "gp", source: { system: { quantity: 3 } } }] };
  const plan = planWallet(state, [{ ...coins[1], amount: 25 }], [], {
    exchange: market,
    makeId: () => "silver",
  });
  assert.deepEqual(
    plan.steps.map((step) => [step.kind, step.after]),
    [
      ["item", 0],
      ["create", 5],
    ],
  );
  assert.equal(plan.rewards[plan.steps[1].rewardIndex].sourceId, "Item.sp");
});
