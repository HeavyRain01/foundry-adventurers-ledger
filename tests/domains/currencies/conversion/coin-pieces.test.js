import test from "node:test";
import assert from "node:assert/strict";
import {
  exchangeTable,
  cost,
} from "../../../../scripts/domains/currencies/conversion/exchange-core.js";
import {
  sliderAmount,
  sliderPosition,
  splitExchange,
  supportedAmount,
} from "../../../../scripts/domains/currencies/conversion/coin-pieces-core.js";
import {
  poolTerms,
  asCoins,
  fromCoins,
} from "../../../../scripts/domains/currencies/conversion/exchange-terms-core.js";
import { balancedAmounts } from "../../../../scripts/domains/transactions/shared/terms/party-balance-core.js";
import { validShare } from "../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import {
  confirmedPayments,
  confirmedRewards,
} from "../../../../scripts/domains/reporting/statistics/statistics-core.js";
import { planContribution } from "../../../../scripts/domains/transactions/settlement/contribution-core.js";
import { planWallet } from "../../../../scripts/domains/currencies/wallets/wallet-core.js";

const currency = (label, rate, precision) => ({
  kind: "actor",
  unit: "currency",
  label,
  rate,
  precision,
  path: "system.currency." + label,
});
const crown = currency("crown", "1", 0.5);
const floren = currency("floren", "3", 0.25);
const table = exchangeTable([crown, floren], true);
const exchange = splitExchange(table);
const quote = {
  exchange,
  lines: [
    { ...crown, amount: 1 },
    { ...floren, amount: 1 },
  ],
  rewards: [
    { ...floren, amount: 0.5 },
    { ...crown, amount: 1 },
  ],
};
const snapshot = poolTerms(quote);
const [price] = snapshot.lines;
const [reward] = snapshot.rewards;
const amounts = (line, total, caps) => balancedAmounts(line, BigInt(total), caps.map(BigInt));
const coins = (line, amount) =>
  asCoins(exchange, line, amount).map((part) => [part.label, part.amount]);

test("Price and Rewards share a value scale even if a quarter Floren is not a multiple of a half Crown", () => {
  assert.deepEqual(exchange.pieceMinimums, [0, 3]);
  assert.equal(snapshot.lines.length, 1);
  assert.equal(snapshot.rewards.length, 1);
  assert.deepEqual(amounts(price, price.amount, [16, 16]), [8, 8]);
  assert.deepEqual(amounts(reward, reward.amount, [10, 10]), [5, 5]);
  assert.deepEqual(coins(price, 8), [
    ["floren", 0.5],
    ["crown", 0.5],
  ]);
  assert.deepEqual(coins(reward, 5), [
    ["floren", 0.25],
    ["crown", 0.5],
  ]);
  assert.equal(fromCoins(exchange, price, [0.25, 0.5]), 5);
  assert.equal(fromCoins(exchange, price, [0.25, 0.25]), null);
  assert.deepEqual(coins(price, 1), []);
});

test("Even, uneven and wallet-limited offers never invent pieces or strand an impossible remainder", () => {
  assert.deepEqual(amounts(price, 2, [2, 2, 2]), [2, 0, 0]);
  assert.deepEqual(amounts(price, 3, [3, 3]), [3, 0]);
  assert.deepEqual(amounts(price, 4, [4, 4]), [2, 2]);
  assert.deepEqual(amounts(price, 5, [5, 5]), [3, 2]);
  assert.deepEqual(amounts(price, 16, [3, 14]), [3, 13]);
  assert.deepEqual(amounts(price, 16, [0, 16]), [0, 16]);
  assert.equal(validShare([price], [1]), false);
  assert.equal(validShare([price], [15]), false);
  assert.equal(validShare([price], [13]), true);
  assert.equal(sliderPosition(price, 16), 14);
  assert.equal(sliderAmount(price, 1), 2);
  assert.equal(sliderAmount(price, 2), 3);
  assert.equal(sliderAmount(price, 13), 14);
  assert.equal(sliderAmount(price, 14), 16);
});

test("Automatic balancing retries when a nearer share would strand another wallet", () => {
  const sources = [7, 4].map((rate, index) => currency("coin" + index, String(rate), 0));
  const rates = splitExchange(exchangeTable(sources, false));
  const [line] = poolTerms({
    exchange: rates,
    lines: [{ ...sources[0], amount: 4 }],
    rewards: [],
  }).lines;

  assert.deepEqual(amounts(line, 28, [7, 12, 12]), [4, 12, 12]);
});

test("Custom rates skip exactly the unreachable shares in both directions", () => {
  const sources = [13, 9, 6].map((rate, index) => currency("coin" + index, String(rate), 0));
  const rates = splitExchange(exchangeTable(sources, false));
  const [line] = poolTerms({
    exchange: rates,
    lines: [{ ...sources[0], amount: 10 }],
    rewards: [],
  }).lines;
  const possible = new Set([0]);

  for (let amount = 1; amount <= line.amount; amount++)
    if ([6, 9, 13].some((weight) => possible.has(amount - weight))) possible.add(amount);

  let position = 0;

  for (const amount of possible) {
    assert.ok(supportedAmount(line, amount));
    if (!possible.has(line.amount - amount)) continue;
    assert.equal(sliderAmount(line, position), amount);
    assert.equal(sliderPosition(line, amount), position++);

    const parts = asCoins(rates, line, amount);

    assert.equal(
      parts.reduce((sum, part) => sum + cost(part, part.amount), 0n),
      BigInt(amount),
    );
  }
  assert.equal(position - 1, sliderPosition(line, line.amount));
});

test("Large custom rewards always resolve to the exact quantity of real coins", () => {
  const sources = [403, 401, 399, 397, 393].map((rate, index) =>
    currency("coin" + index, String(rate), 0),
  );
  const rates = splitExchange(exchangeTable(sources, false));
  const [line] = poolTerms({
    exchange: rates,
    lines: [],
    rewards: [{ ...sources.at(-1), amount: 30 }],
  }).rewards;
  const pieces = asCoins(rates, line);

  assert.deepEqual(
    pieces.map(({ label, amount }) => [label, amount]),
    [["coin4", 30]],
  );
});

test("New installments preserve real change and leave a payable balance", () => {
  const invoice = { snapshot: { ...quote, version: 8, rewardRelease: "onFulfillment" } };
  const installment = (amount) => planContribution(invoice, { version: 1, units: [amount] });

  assert.equal(installment(1), null);
  assert.equal(installment(15), null);

  const payment = installment(5);
  const state = { actorSource: { system: { currency: { crown: 2, floren: 0 } } } };
  const { receipt } = planWallet(state, payment.lines, [], { exchange });

  assert.equal(receipt.paid[0].amount, 2);
  assert.equal(receipt.back[0].amount, 0.25);
  assert.equal(receipt.back[0].label, "floren");
  assert.ok(
    planWallet(state, payment.lines, [], { exchange: { ...exchange, change: false } }).status,
  );
  invoice.contributions = [{ amounts: payment.amounts }];
  assert.equal(installment(11).final, true);
});

test("Statistics show net coins, never internal units", () => {
  const invoice = {
    snapshot,
    status: "paid",
    history: { version: 1, events: [{ type: "fulfilled", worldSeconds: 100 }] },
  };
  const totals = (rows) =>
    rows.map(({ line, quantity, quantityScale }) => [line.label, quantity, quantityScale]);

  assert.deepEqual(totals(confirmedPayments([invoice])), [
    ["floren", 100n, 100n],
    ["crown", 100n, 100n],
  ]);
  assert.deepEqual(totals(confirmedRewards([invoice])), [
    ["floren", 50n, 100n],
    ["crown", 100n, 100n],
  ]);
});

test("Previously issued splits, excluded coins and whole-coin systems retain their units", () => {
  const old = poolTerms({ ...quote, exchange: { ...table, splitUnit: "smallest" } });

  assert.deepEqual(
    old.lines.map((line) => line.amount),
    [1, 1],
  );

  const excluded = { ...currency("other", "", 0), amount: 1 };

  assert.deepEqual(poolTerms({ ...quote, lines: [...quote.lines, excluded] }).lines, [
    price,
    excluded,
  ]);

  const whole = splitExchange(
    exchangeTable([currency("gp", "100", 0), currency("cp", "1", 0)], false),
  );

  assert.equal(whole.splitUnit, "smallest");
  assert.equal(sliderPosition({}, 632), 632);
  assert.equal(sliderAmount({}, 632), 632);
});
