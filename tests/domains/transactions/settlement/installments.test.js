import {
  encodeNative,
  decodeNative,
} from "../../../../scripts/infrastructure/persistence/journals/native-core.js";
import test from "node:test";
import assert from "node:assert/strict";
import { exchangeTable } from "../../../../scripts/domains/currencies/conversion/exchange-core.js";
import {
  fromCoins,
  asCoins,
  poolTerms,
} from "../../../../scripts/domains/currencies/conversion/exchange-terms-core.js";
import {
  chargeProgress,
  planContribution,
} from "../../../../scripts/domains/transactions/settlement/contribution-core.js";
import { planWallet } from "../../../../scripts/domains/currencies/wallets/wallet-core.js";

const coins = ["gp", "sp", "cp"].map((unit, index) => ({
  kind: "actor",
  unit: "currency",
  label: unit,
  path: "system.currency." + unit,
  rate: "1/" + 10 ** index,
  precision: 0,
}));
const exchange = { ...exchangeTable(coins, true), splitUnit: "smallest" };
const snapshot = {
  version: 8,
  rewardRelease: "onFulfillment",
  exchange,
  lines: [{ ...coins[0], amount: 5 }],
  rewards: [],
};
const selection = (amount) => ({ version: 1, units: [amount] });
const wallet = (gp, sp) => ({ actorSource: { system: { currency: { gp, sp, cp: 0 } } } });

test("The mixed editor can address every copper even on an evenly divisible quote", () => {
  const [line] = poolTerms({ ...snapshot, lines: [{ ...coins[0], amount: 20 }] }, 2).lines;

  assert.equal(line.amount, 2000);
  assert.equal(fromCoins(exchange, line, [6, 3, 2]), 632);
  assert.deepEqual(
    asCoins(exchange, line, 632).map((c) => c.amount),
    [6, 3, 2],
  );
  assert.equal(fromCoins(exchange, line, [0, 0, 1.5]), null);
  assert.equal(fromCoins(exchange, line, [-1, 0, 0]), null);
});

test("Converted installments settle the exact net remainder once even after change", () => {
  const plan = planContribution({ snapshot }, selection(250));

  assert.equal(plan.final, false);

  const payment = planWallet(wallet(3, 0), plan.lines, [], { exchange });

  assert.equal(payment.receipt.paid[0].amount, 3);
  assert.equal(payment.receipt.back[0].amount, 5);

  const invoice = {
    snapshot,
    contributions: [{ amounts: plan.amounts, receipt: payment.receipt }],
  };

  assert.equal(chargeProgress(invoice)[0].remaining, 250);
  assert.equal(planContribution(invoice, selection(251)), null);
  assert.equal(planContribution(invoice, selection(0)), null);
  assert.equal(planContribution(invoice, selection(0.5)), null);
  assert.equal(planContribution(invoice, [1]), null);

  const last = planContribution(invoice);

  assert.equal(last.final, true);
  assert.equal(last.lines[0].amount, 250);
  assert.equal(planWallet(wallet(2, 5), last.lines, [], { exchange }).receipt.back.length, 0);
  assert.equal(
    planContribution({ snapshot: { ...snapshot, exchange: undefined } }, selection(250)),
    null,
  );
});

test("A legacy installment retains its value when a later payment uses smaller coins", () => {
  const invoice = { snapshot, contributions: [{ amounts: [1] }] };

  assert.equal(planContribution(invoice, selection(401)), null);

  const payment = planContribution(invoice, selection(325));

  invoice.contributions.push({ amounts: payment.amounts });
  assert.equal(chargeProgress(invoice)[0].remaining, 75);
  assert.equal(planContribution(invoice, selection(75)).final, true);
});

test("Journal saves accept legacy amounts and versioned converted installments", () => {
  const invoice = {
    snapshot: { ...snapshot, actorId: "aaaaaaaaaaaaaaaa", recipientId: "bbbbbbbbbbbbbbbb" },
    status: "partial",
    contributions: [{ amounts: [1] }, { amounts: selection(250) }],
  };
  const entry = encodeNative("invoice", invoice);

  assert.deepEqual(decodeNative("invoice", entry).contributions, invoice.contributions);
  for (const amounts of [
    selection(-1),
    selection("1"),
    { version: 2, units: [1] },
    { version: 1, units: null },
  ]) {
    assert.throws(() => encodeNative("invoice", { ...invoice, contributions: [{ amounts }] }));
  }
});

test("Every displayed mixed share round-trips when not all coin weights divide each other", () => {
  const units = coins.map((coin, index) => ({ ...coin, rate: ["8", "3", "2"][index] }));
  const table = { ...exchangeTable(units, true), splitUnit: "smallest" };
  const [line] = poolTerms({
    ...snapshot,
    exchange: table,
    lines: [{ ...units[0], amount: 2 }],
  }).lines;
  const pieces = asCoins(table, line, 3);

  assert.deepEqual(
    pieces.map(({ label, amount }) => [label, amount]),
    [["cp", 3]],
  );
  assert.equal(fromCoins(table, line, [0, 3]), 3);
});
