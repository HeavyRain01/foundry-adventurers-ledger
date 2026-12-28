import assert from "node:assert/strict";
import test from "node:test";
import { currencyPathParts } from "../../../../scripts/domains/currencies/tenders/currency-paths-core.js";
import {
  storedBalance,
  storedItemBalance,
  actorWriteAmount,
  itemWriteAmount,
} from "../../../../scripts/domains/currencies/wallets/balances-core.js";
import { planWallet } from "../../../../scripts/domains/currencies/wallets/wallet-core.js";

test("Currency paths only traverse own properties under system", () => {
  assert.deepEqual(currencyPathParts("system.purse.cash_2"), ["system", "purse", "cash_2"]);
  for (const path of [
    null,
    "system",
    "system.cash[0]",
    "system.2",
    "system.a..b",
    "flags.cash",
    "system.prototype",
    "system.constructor.name",
    "system.__proto__.cash",
  ]) {
    assert.equal(currencyPathParts(path), null);
  }

  const source = { system: Object.create({ coins: 3 }) };

  assert.equal(storedBalance(source, "system.coins"), null);
  assert.equal(storedBalance(source, "system.missing.coins"), null);
});

test("Actor decimal text and canonical Item quantity strings keep their respective storage types", () => {
  const source = { system: { cash: "3.25", quantity: "3", count: "3" } };

  assert.equal(storedBalance(source, "system.cash", 2), 3.25);
  assert.equal(storedBalance(source, "system.cash", 0.5), null);
  assert.equal(actorWriteAmount(source, "system.cash", 2.25), "2.25");
  assert.equal(storedItemBalance(source, "system.cash"), null);
  assert.equal(storedItemBalance(source, "system.count"), null);
  assert.equal(storedItemBalance(source, "system.quantity"), 3);
  assert.equal(itemWriteAmount(source, "system.quantity", 2), "2");
  assert.equal(itemWriteAmount(source, "system.count", 2), 2);
});

test("A larger minimum leaves the unspendable amount in the payer's balance", () => {
  const state = {
    actorSource: { system: { cash: "1.25" } },
    inventory: [],
    balancePrecision: () => 2,
  };
  const cash = { kind: "actor", path: "system.cash", label: "Cash", precision: 0.5, amount: 1 };
  const plan = planWallet(state, [cash], [], { currencyPolicy: {} });

  assert.equal(plan.steps[0].before, 1.25);
  assert.equal(plan.steps[0].after, 0.25);
  assert.equal(plan.receipt.paid[0].amount, 1);
  assert.equal(state.actorSource.system.cash, "1.25");
  assert.equal(
    planWallet(state, [{ ...cash, amount: 1.5 }], [{ ...cash, amount: 2 }], {}).status,
    "insufficient",
  );
});
