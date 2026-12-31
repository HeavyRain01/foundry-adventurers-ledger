import { createCurrencyService } from "../../../../../scripts/domains/currencies/currency-service.js";
import { currencyRepository } from "../../../../../scripts/infrastructure/foundry/currency-repository.js";
import assert from "node:assert/strict";
import test from "node:test";
import { previewSplit } from "../../../../../scripts/domains/transactions/shared/split/conversion-preview-core.js";
import { reportingSettings } from "../../../../../scripts/infrastructure/foundry/reporting-currencies.js";
import { quoteExchange } from "../../../../../scripts/domains/transactions/quotes/quote-exchange.js";
import {
  currencyTenders,
  currencyVisible,
} from "../../../../../scripts/infrastructure/foundry/currency-setting.js";

function choice(label, precision, rate, extra = {}) {
  return { definition: { kind: "actor", precision }, label, rate, visible: true, ...extra };
}

function preview(choices, price, wallets, options = {}) {
  return previewSplit(
    { choices, conversions: true, allowChange: true, ...options },
    price,
    2,
    wallets,
  );
}

const amounts = (coins) =>
  coins.filter((coin) => coin.amount).map((coin) => [coin.label, coin.amount]);
const crown = choice("Crown", 0.5, "1");
const floren = choice("Floren", 0.25, "3", { visible: false });
const falseCoin = choice("FalseCoin", 0.5, "4", { excluded: true });

test("Mixed currencies, capped shares, cash returned and an excluded price use independent balances", () => {
  const wallets = [
    [2.5, 0, 1],
    [2.5, 0, 0],
  ];
  const { actors, unpaid } = preview([crown, floren, falseCoin], [0.5, 1, 1.5], wallets);

  assert.deepEqual(amounts(unpaid), [["FalseCoin", 0.5]]);
  assert.deepEqual(amounts(actors[0].paid), [
    ["Crown", 2.5],
    ["FalseCoin", 1],
  ]);
  for (const actor of actors) {
    assert.deepEqual(amounts(actor.back), [["Floren", 0.25]]);
    assert.deepEqual(amounts(actor.after), [["Floren", 0.25]]);
  }
  assert.deepEqual(wallets, [
    [2.5, 0, 1],
    [2.5, 0, 0],
  ]);
});

test("Without change, impossible exact payments are flagged with no fictional receipt", () => {
  const invoice = preview(
    [crown, floren],
    [0.5, 1],
    [
      [2.5, 0],
      [2.5, 0],
    ],
    { allowChange: false },
  );

  for (const actor of invoice.actors) {
    assert.equal(actor.status, "invalidCurrency");
    assert.equal(actor.paid, undefined);
  }
});

test("Original, unrated and excluded coins keep their own denominations", () => {
  const original = preview([crown, floren], [0.5, 1], undefined, { conversions: false });

  assert.deepEqual(amounts(original.actors[0].share), [
    ["Crown", 0.5],
    ["Floren", 0.5],
  ]);
  assert.deepEqual(amounts(original.actors[1].share), [["Floren", 0.5]]);
  for (const coin of [
    { ...floren, rate: "" },
    { ...floren, excluded: true },
  ]) {
    const split = preview(
      [crown, coin],
      [0, 1],
      [
        [10, 0],
        [0, 0.5],
      ],
    );

    assert.deepEqual(amounts(split.unpaid), [["Floren", 0.5]]);
    assert.deepEqual(split.actors[0].share, []);
  }
});

test("Wallet limits move a payable share and preserve the shortfall in exact cents", () => {
  const euro = choice("Euro", 0.01, "1");
  const token = choice("Token", 0, "2", {
    visible: false,
    definition: { kind: "item", path: "system.quantity" },
    uuid: "Item.test",
  });
  const split = preview(
    [euro, token],
    [5.01, 0],
    [
      [0.01, 0],
      [0, 3],
    ],
  );

  assert.deepEqual(amounts(split.actors[0].paid), [["Euro", 0.01]]);
  assert.deepEqual(amounts(split.actors[1].paid), [["Token", 3]]);
  assert.deepEqual(amounts(split.actors[1].back), [["Euro", 1]]);
  assert.deepEqual(amounts(preview([euro], [5.01], [[2], [3]]).unpaid), [["Euro", 0.01]]);
});

test("Preview validates every price and simulated wallet before allocating", () => {
  for (const bad of [0.1, -1, Infinity, NaN]) {
    assert.equal(preview([crown], [bad]), undefined);
    assert.equal(preview([crown], [1], [[bad], [0]]), undefined);
  }
  for (const count of [1, 2.1, 21])
    assert.equal(previewSplit({ choices: [crown] }, [1], count), undefined);
  assert.equal(previewSplit({ choices: [crown] }, [1], 20).actors.length, 20);
});

function environment(context) {
  const settings = {};

  globalThis.game = {
    system: { id: "TheWitcherTRPG", version: "v14.2.1" },
    i18n: { localize: (key) => key },
    user: { isGM: true },
    settings: {
      get: (_module, key) => settings[key] ?? {},
      set: (_module, key, value) => {
        settings[key] = value;
      },
    },
  };
  globalThis.CONFIG = {
    WITCHER: {
      currency: { crown: "Crown", falsecoin: "FalseCoin", newcoin: "New coin" },
      currencyRates: { crown: 1, falsecoin: 2, newcoin: 4 },
      currencyConverter: { excluded: ["newcoin"] },
    },
  };
  context.after(() => {
    delete globalThis.CONFIG;
    delete globalThis.game;
  });

  return settings;
}

const labels = (coins) => coins.map((coin) => coin.label);

test("A system supplies arbitrary exclusions, and a GM can reverse them for future quotes", async (context) => {
  const settings = environment(context);
  const before = reportingSettings();

  assert.deepEqual(labels(before.choices), ["Crown", "FalseCoin"]);

  const draft = reportingSettings({ editing: true });
  const baseline = JSON.stringify(draft);
  const coins = draft.choices;
  const issue = () =>
    quoteExchange(
      { conversions: "on", extraCurrencies: coins.map((coin) => coin.key) },
      [],
      currencyTenders(),
      { settings: reportingSettings(), visible: currencyVisible },
    );
  const issued = await issue();

  for (const coin of coins) coin.excluded = !coin.excluded;
  assert.equal(
    await createCurrencyService(currencyRepository).saveReportingSettings(draft, baseline),
    undefined,
  );
  assert.deepEqual(labels(reportingSettings().choices), ["New coin"]);
  assert.deepEqual(labels((await issue()).coins), ["New coin"]);
  assert.deepEqual(labels(issued.coins), ["Crown", "FalseCoin"]);
  assert.equal(settings.paymentCurrencies.reporting.rates[coins[1].key], "2");
  assert.equal(
    await createCurrencyService(currencyRepository).saveReportingSettings(draft, baseline),
    "CurrencySettingsChanged",
  );
});
