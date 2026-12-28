import assert from "node:assert/strict";
import test from "node:test";
import { amountUnits } from "../../../../scripts/core/amount.js";
import { denominations } from "../../../../scripts/core/denominations.js";
import {
  actorWriteAmount,
  storedBalance,
  storedItemBalance,
} from "../../../../scripts/domains/currencies/wallets/balances-core.js";
import {
  paymentMix,
  exchangeTable,
} from "../../../../scripts/domains/currencies/conversion/exchange-core.js";
import { splitExchange } from "../../../../scripts/domains/currencies/conversion/coin-pieces-core.js";
import { planContribution } from "../../../../scripts/domains/transactions/settlement/contribution-core.js";
import { canPay, planWallet } from "../../../../scripts/domains/currencies/wallets/wallet-core.js";

const pieces = denominations(
  [1, 2, 5, 10, 20, 50].map((cents) => ({ name: cents + " cent", value: cents / 100 })),
);
const euro = {
  kind: "actor",
  unit: "currency",
  path: "system.monetary.cash",
  label: "Euro",
  precision: pieces.at(-1).value,
  rate: "1",
};
const token = {
  kind: "actor",
  unit: "currency",
  path: "system.monetary.assets",
  label: "Token",
  precision: 0,
  rate: "2",
};
const wallet = (cash, assets) => ({
  actorSource: { system: { monetary: { cash, assets } } },
  balancePrecision: () => 2,
});
const policy = (convert, change) =>
  convert ? splitExchange(exchangeTable([euro, token], change)) : undefined;
const due = (cents) => [{ ...euro, amount: cents / 100 }];

test("Custom decimal cash fields preserve storage type and reject ambiguous amounts", () => {
  assert.equal(pieces.length, 6);
  for (const cash of ["€5", "5 euros", "5,25", "1e3", "0.001", "-1", "", " 5", "+5", null, false]) {
    const state = wallet(cash, "0");

    assert.equal(storedBalance(state.actorSource, euro.path, 2), null);
    assert.equal(canPay(state, due(1)), false);
  }
  for (const cash of ["0.00", "12", "1.05", "12.5", 12.5]) {
    const source = wallet(cash, "3").actorSource;

    assert.equal(storedBalance(source, euro.path, 0.01), Number(cash));
    assert.equal(typeof actorWriteAmount(source, euro.path, 1.05), typeof cash);
  }
  assert.equal(storedItemBalance({ system: { cash: "2" } }, "system.cash"), null);
});

function checkPayment(state, exchange, cents, expected) {
  const planned = planWallet(state, due(cents), [], { exchange });

  assert.equal(!planned.status, expected);
  if (!expected || !exchange) return;

  const { paid, back } = planned.receipt;
  const valueInCents = (rows) =>
    rows.reduce(
      (sum, coin) => sum + amountUnits(coin.amount, coin.precision) * Number(coin.weight),
      0,
    );

  assert.equal(valueInCents(paid) - valueInCents(back), cents);
  if (!exchange.change) assert.deepEqual(back, []);
}

for (const conversions of [false, true])
  for (const change of [false, true])
    test("Custom Euro wallet with conversions " + conversions + " and change " + change, () => {
      const exchange = policy(conversions, change);

      for (const cash of [0, 1, 2, 5, 10, 20, 50, 99, 100, 199, 200, 401])
        for (const tokens of [0, 1, 2, 3])
          for (const cents of [
            1, 2, 5, 10, 20, 50, 99, 100, 199, 200, 201, 250, 399, 400, 499, 500, 601, 1002,
          ]) {
            const state = wallet(String(cash / 100), String(tokens));
            const exact = cents - Math.min(Math.floor(cents / 200), tokens) * 200 <= cash;
            const possible = conversions
              ? change
                ? cash + tokens * 200 >= cents
                : exact
              : cash >= cents;

            checkPayment(state, exchange, cents, possible);
          }
    });

test("Change never uses an excluded asset or a reward that has not been granted", () => {
  const funds = wallet("0.01", "10");
  const exchange = splitExchange(exchangeTable([euro], true));

  assert.equal(paymentMix(exchange, due(2), funds).status, "insufficient");
  assert.equal(planWallet(funds, due(2), due(2), { exchange }).status, "insufficient");
  assert.equal(
    planWallet(wallet("0", "2"), due(100), [], { exchange: policy(true, false) }).status,
    "invalidCurrency",
  );
});

test("Euro installments keep cent precision without trusting a client-supplied fraction of a cent", () => {
  const snapshot = {
    version: 8,
    rewardRelease: "onFulfillment",
    exchange: policy(true, true),
    lines: due(501),
    rewards: [],
  };
  const invoice = { snapshot, contributions: [] };

  for (const units of [0, -1, 0.015, 5.02, "1", Number.NaN])
    assert.equal(planContribution(invoice, { version: 1, units: [units] }), null);
  for (const units of [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 1.13]) {
    const payment = planContribution(invoice, { version: 1, units: [units] });

    assert.equal(payment.final, units === 1.13);
    invoice.contributions.push({ amounts: payment.amounts });
  }
  assert.deepEqual(planContribution(invoice).lines, []);
});
