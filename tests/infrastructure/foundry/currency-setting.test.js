import { createCurrencyService } from "../../../scripts/domains/currencies/currency-service.js";
import { currencyRepository } from "../../../scripts/infrastructure/foundry/currency-repository.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  configuredCurrencyDefinitions,
  currencyTenders,
} from "../../../scripts/infrastructure/foundry/currency-setting.js";
import {
  collectPrice,
  selectedCurrency,
} from "../../../scripts/domains/currencies/tenders/tender-core.js";

function mockCurrencySettings(context) {
  const settings = new Map();

  context.after(() => {
    delete globalThis.game;
    delete globalThis.CONFIG;
  });
  globalThis.game = {
    settings: {
      get: (_module, key) => settings.get(key) ?? {},
      set: (_module, key, value) => settings.set(key, value),
    },
    system: { id: "dnd5e", version: "20.0.0" },
    user: { isGM: true },
    i18n: { localize: (key) => key },
  };
  globalThis.CONFIG = {
    DND5E: { currencies: { gp: { abbreviation: "gp" } } },
  };
}

test("currency icon changes preserve legacy prepared tenders and exclude icons from issued prices", async (context) => {
  mockCurrencySettings(context);

  const legacyId = '{"kind":"actor","path":"system.currency.gp","label":"gp"}';
  const tender = { kind: "actor", label: "gp", path: "system.currency.gp" };
  const icon = "icons/commodities/currency/coin-inset-crown-gold.webp";
  const price = [{ tenderId: legacyId, amount: 3 }];
  const before = JSON.stringify(collectPrice(price, currencyTenders()));

  assert.ok(currencyTenders().has(legacyId));
  assert.equal(
    await createCurrencyService(currencyRepository).saveCurrencies([{ ...tender, icon }]),
    null,
  );
  assert.deepEqual(configuredCurrencyDefinitions(), [{ ...tender, icon }]);
  assert.deepEqual([...currencyTenders().keys()], [JSON.stringify(tender)]);

  const after = JSON.stringify(collectPrice(price, currencyTenders()));

  assert.equal(after, before);
  assert.deepEqual(JSON.parse(after), [{ ...tender, precision: 0, unit: "currency", amount: 3 }]);
  assert.equal(selectedCurrency(currencyTenders(), legacyId.replace('"gp"', '"sp"')), undefined);
  assert.equal(
    await createCurrencyService(currencyRepository).saveCurrencies([{ ...tender, icon: "" }]),
    null,
  );
  assert.deepEqual(configuredCurrencyDefinitions(), [tender]);
});

test("an existing Witcher currency inherits precision once and an explicit opt-out survives reload", async (context) => {
  mockCurrencySettings(context);
  globalThis.game.system.id = "TheWitcherTRPG";

  const crown = { kind: "actor", label: "Crown", path: "system.currency.crown" };
  const legacy = { definitions: [crown] };

  await globalThis.game.settings.set("adventurers-ledger", "paymentCurrencies", legacy);

  const selection = [{ tenderId: JSON.stringify(crown), amount: "0.29" }];

  assert.equal(collectPrice(selection, currencyTenders())[0].precision, 2);

  const [definition] = configuredCurrencyDefinitions();

  await createCurrencyService(currencyRepository).saveCurrencies([{ ...definition, precision: 0 }]);
  assert.equal(configuredCurrencyDefinitions()[0].precision, 0);
  assert.equal(collectPrice(selection, currencyTenders()), null);
  for (const system of ["dnd5e", "pf2e", "unknown"]) {
    globalThis.game.system.id = system;
    await createCurrencyService(currencyRepository).saveCurrencies([{ ...crown, precision: 2 }]);
    assert.equal(collectPrice(selection, currencyTenders()), null);
  }
});

function witcherDefaults(context) {
  mockCurrencySettings(context);
  globalThis.game.system.id = "TheWitcherTRPG";

  const currencyRates = { crown: 1, oren: 1, floren: 3, lintar: 2, ducat: 1 / 3, bizant: 4 };
  const names = [...Object.keys(currencyRates), "falsecoin"];

  globalThis.CONFIG.WITCHER = {
    currencyRates,
    currency: Object.fromEntries(names.map((name) => [name, name])),
    currencyConverter: { excluded: ["falsecoin"] },
  };

  return names;
}

test("Every Witcher currency has halves and coins above Crown have quarters", (context) => {
  witcherDefaults(context);

  const definitions = configuredCurrencyDefinitions();

  assert.deepEqual(
    definitions.map((coin) => coin.precision),
    [0.5, 0.5, 0.25, 0.25, 0.5, 0.25, 0.5],
  );
  for (const coin of definitions) {
    const pieces = coin.denominations.map((piece) => piece.value);

    assert.deepEqual(pieces, coin.precision === 0.25 ? [0.5, 0.25] : [0.5]);
  }
});

const WITCHER_CHECKOUT = "AUTOMATICALLY REPLACED BY GITHUB WORKFLOW ACTION";

test("Witcher source checkouts retain all defaults and respect saved lists", async (context) => {
  const names = witcherDefaults(context);
  const { game } = globalThis;

  game.system.version = WITCHER_CHECKOUT;

  const definitions = configuredCurrencyDefinitions();
  const custom = { kind: "actor", path: "system.currency.crown", label: "Custom", precision: 0 };

  assert.deepEqual(
    definitions.map((coin) => coin.path),
    names.map((unit) => "system.currency." + unit),
  );
  for (const saved of [[custom], []]) {
    await game.settings.set("adventurers-ledger", "paymentCurrencies", { definitions: saved });
    assert.deepEqual(configuredCurrencyDefinitions(), saved);
  }
});

test("Witcher source support requires the exact marker and working currency tables", (context) => {
  witcherDefaults(context);

  const { game, CONFIG } = globalThis;

  for (const version of ["v14.2.0", "v14.2.1-beta.1", "unknown", undefined]) {
    game.system.version = version;
    assert.deepEqual(configuredCurrencyDefinitions(), []);
  }
  game.system.version = WITCHER_CHECKOUT;
  game.system.id = "dnd5e";
  assert.deepEqual(configuredCurrencyDefinitions(), []);
  game.system.id = "TheWitcherTRPG";
  delete CONFIG.WITCHER.currencyRates.oren;
  assert.deepEqual(configuredCurrencyDefinitions(), []);
  delete CONFIG.WITCHER;
  assert.deepEqual(configuredCurrencyDefinitions(), []);
});
