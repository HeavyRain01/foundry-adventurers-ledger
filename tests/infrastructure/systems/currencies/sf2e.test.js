import test from "node:test";
import assert from "node:assert/strict";
import {
  currencySystem,
  currencyProvider,
} from "../../../../scripts/infrastructure/systems/currencies/currency-system.js";
import {
  currencyTenders,
  catalogCurrencyChoices,
} from "../../../../scripts/infrastructure/foundry/currency-setting.js";
import { reportingSettings } from "../../../../scripts/infrastructure/foundry/reporting-currencies.js";
import {
  resolveRewards,
  rewardAvailable,
} from "../../../../scripts/infrastructure/foundry/foundry-rewards.js";
import {
  paymentState,
  canApplyPayment,
} from "../../../../scripts/infrastructure/foundry/foundry-payment.js";
import {
  planPayment,
  resourceBalance,
} from "../../../../scripts/domains/transactions/settlement/payment-core.js";
import { movementCurrency } from "../../../../scripts/domains/currencies/conversion/reporting-rates-core.js";
import { copyQuote } from "../../../../scripts/domains/transactions/quotes/copy-quote-core.js";

function setup(t) {
  class Coins {
    constructor({ credits, upb }) {
      this.copperValue = (credits ?? upb) * 10;
    }
  }

  globalThis.game = {
    user: { isGM: true },
    system: { id: "sf2e", version: "1.7.2" },
    settings: { get: () => ({}) },
    i18n: { localize: (key) => key },
    pf2e: { Coins },
  };
  globalThis.CONFIG = { PF2E: { currencies: { credits: "Credits", upb: "UPB" } } };
  t.after(() => {
    delete globalThis.game;
    delete globalThis.CONFIG;
  });

  return currencySystem();
}

function stick(id, balance, stored = balance ? { sp: balance } : {}) {
  return {
    id,
    name: "Custom name",
    type: "treasure",
    isCurrency: true,
    unit: "credits",
    system: { price: { value: { credits: balance } } },
    toObject: () => ({ system: { price: { value: { ...stored } }, quantity: 1 } }),
    getFlag: () => undefined,
  };
}

function wallet(...items) {
  return paymentState({ items, toObject: () => ({}) });
}

test("SF2e grants have stable identities for reporting and copying, with fresh native data", async (t) => {
  const profile = setup(t);
  const tenders = currencyTenders();
  const selections = [...tenders.keys()].map((tenderId) => ({ tenderId, amount: 3 }));
  const rewards = await resolveRewards(selections, tenders);
  const { choices, reference, display } = reportingSettings();

  assert.deepEqual(
    choices.map((entry) => entry.rate),
    ["1", "1"],
  );
  assert.equal(reference, choices[0].key);
  assert.equal(display, reference);
  assert.deepEqual(
    rewards.map((line) => line.data.system.slug),
    ["credstick", "upb"],
  );
  assert.deepEqual(
    rewards.map((line) => movementCurrency(line, choices)),
    choices,
  );
  assert.equal(await rewardAvailable(rewards[0]), true);
  assert.deepEqual(
    copyQuote({ lines: [], rewards }, [], catalogCurrencyChoices()).rewardSelections,
    selections,
  );
  rewards[0].data.system.quantity = 9;
  assert.equal(profile.nativeGrant(rewards[0].sourceId).data.system.quantity, 1);
  assert.equal(currencyProvider("pf2e").nativeGrant(rewards[0].sourceId), null);
});

test("SF2e verifies zero balances, permissions and recovery without consuming the stick", (t) => {
  const [credits] = setup(t).definitions;
  const first = stick("first", 3);
  const second = stick("second", 4);
  const state = wallet(first, second);
  const { steps } = planPayment(state, [{ ...credits, amount: 5 }]);

  assert.deepEqual(
    steps.map((step) => step.after),
    [0, 2],
  );
  assert.equal(resourceBalance(steps[0], wallet(stick("first", 0))), 0);
  assert.equal(resourceBalance(steps[0], wallet()), null);
  assert.equal(resourceBalance(steps[0], wallet(stick("first", 5, { sp: 4 }))), null);
  assert.equal(planPayment(state, [{ ...credits, amount: 8 }]).status, "insufficient");
  first.canUserModify = (viewer, operation) => operation === "delete";
  assert.equal(canApplyPayment({ items: new Map([[first.id, first]]) }, [steps[0]]), false);
});

test("SF2e ignores unrelated treasure and refuses unsupported sources and paths", async (t) => {
  const profile = setup(t);
  const [credits] = profile.definitions;

  assert.equal(profile.itemCoin({ ...stick("fake", 3), isCurrency: false }), null);
  assert.equal(profile.itemCoin({ ...stick("gold", 2), unit: "gp" }), null);
  assert.equal(profile.nativeGrant("Item.unrelated"), null);
  assert.equal(profile.supportsEffects, false);
  assert.equal(profile.allowsItem({ type: "class", system: {} }), false);

  const invalid = new Map([["bad", { ...credits, path: "system.quantity" }]]);

  assert.equal(await resolveRewards([{ tenderId: "bad", amount: 1 }], invalid), null);
  globalThis.game.user.isGM = false;
  assert.equal(await resolveRewards([], invalid), null);
  delete globalThis.game.pf2e;
  assert.equal(currencySystem().currencies()[0].rate, "");
});
