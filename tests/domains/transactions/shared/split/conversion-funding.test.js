import { copyQuote } from "../../../../../scripts/domains/transactions/quotes/copy-quote-core.js";
import { tenderKey } from "../../../../../scripts/domains/currencies/tenders/tender-core.js";
import test from "node:test";
import assert from "node:assert/strict";
import { planActorShare } from "../../../../../scripts/domains/transactions/shared/shared-settlement-core.js";
import { paymentIntent } from "../../../../../scripts/domains/currencies/wallets/wallet-core.js";
import {
  exchangeTable,
  paymentMix,
} from "../../../../../scripts/domains/currencies/conversion/exchange-core.js";
import {
  createSharedQuote,
  priceUnits,
} from "../../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import { fundPrices } from "../../../../../scripts/domains/transactions/shared/split/party-funding-core.js";

const coins = ["gp", "sp", "cp"].map((unit, index) => ({
  kind: "actor",
  unit: "currency",
  label: unit,
  path: "system.currency." + unit,
  rate: "1/" + 10 ** index,
  precision: 0,
}));
const group = {
  id: "trip",
  split: true,
  approval: "everyone",
  quote: { lines: [{ ...coins[0], amount: 4 }], exchange: exchangeTable(coins, true) },
  recipients: ["Cora", "Elin"].map((name) => ({
    actorId: name,
    recipientId: name,
    actorName: name,
    recipientName: name,
  })),
};
const state = (gp, sp) => ({ actorSource: { system: { currency: { gp, sp, cp: 0 } } } });
const wallets = (actorId) => state(actorId === "Cora" ? 1 : 2, 5);

test("The split can use silver to cover a price divisible in gold when wallets require it", () => {
  const record = fundPrices(createSharedQuote(group, wallets), wallets);

  assert.equal(record.snapshot.lines[0].label, "sp");
  assert.deepEqual(
    record.shares.map((row) => row.amounts),
    [[15], [25]],
  );

  const edited = { ...group, offerUnits: priceUnits(record.snapshot) };

  assert.equal(
    createSharedQuote(edited, () => state(4, 0)),
    null,
  );
});

test("Copying a converted bill reopens the original price and change rule", () => {
  const record = createSharedQuote(group, wallets);
  const currencies = new Map(coins.map((coin) => [tenderKey(coin), { id: coin.label }]));

  record.snapshot.currencyPolicy = { conversions: "on", allowChange: false };

  const draft = copyQuote(record.snapshot, [], currencies);

  assert.deepEqual(draft.selections, [{ tenderId: "gp", amount: 4 }]);
  assert.equal(draft.allowChange, false);
});

test("The last approval cannot substitute other coins for an earlier payment choice", () => {
  const { exchange } = group.quote;
  const lines = [{ ...coins[1], amount: 25 }];
  const recorded = paymentIntent(paymentMix(exchange, lines, state(3, 0)));
  const plan = (wallet) =>
    planActorShare({ amounts: [25] }, { lines, exchange, rewards: [] }, wallet, null, recorded);

  assert.equal(plan(state(3, 0)).receipt.back[0].amount, 5);
  assert.equal(plan(state(2, 5)).status, "invalidContribution");
});

test("An original-coins quote keeps the actual debits in its receipt", () => {
  const snapshot = {
    lines: group.quote.lines,
    rewards: [],
    currencyPolicy: { conversions: "off" },
  };
  const share = { amounts: [3] };
  const plan = planActorShare(share, snapshot, state(3, 10));

  assert.deepEqual(plan.receipt.paid, [{ ...coins[0], amount: 3 }]);
  assert.deepEqual(plan.receipt.back, []);
  assert.equal(planActorShare(share, snapshot, state(2, 10)).status, "insufficient");
});
