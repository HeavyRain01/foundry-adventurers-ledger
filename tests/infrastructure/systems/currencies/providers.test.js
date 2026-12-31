import assert from "node:assert/strict";
import test from "node:test";
import {
  currencySystem,
  currencySource,
  currencyProvider,
} from "../../../../scripts/infrastructure/systems/currencies/currency-system.js";
import {
  catalogCurrencyChoices,
  currencyTenders,
  configuredCurrencyDefinitions,
  currencyVisible,
} from "../../../../scripts/infrastructure/foundry/currency-setting.js";
import { reportingSettings } from "../../../../scripts/infrastructure/foundry/reporting-currencies.js";
import { tenderKey } from "../../../../scripts/domains/currencies/tenders/tender-core.js";
import { copyQuote } from "../../../../scripts/domains/transactions/quotes/copy-quote-core.js";

const gold = {
  kind: "item",
  label: "Gold",
  path: "system.quantity",
  match: { type: "pf2eCoin", value: "gp" },
};
const source = "Compendium.pf2e.equipment-srd.Item.B6B7tBWJSqOBz5zz";

function environment(context, id, settings = {}) {
  globalThis.game = {
    system: { id, version: "20.0.0" },
    settings: {
      get: (moduleId, key) => {
        assert.equal(moduleId, "adventurers-ledger");

        return settings[key] ?? {};
      },
    },
    i18n: { localize: (key) => key },
  };
  globalThis.CONFIG = {
    DND5E: { currencies: { gp: { abbreviation: "gp", conversion: 1 } } },
    WITCHER: { currency: { crown: "Crown" }, currencyRates: { crown: 1 } },
    PF2E: { currencies: { gp: "Gold" } },
  };
  context.after(() => {
    delete globalThis.game;
    delete globalThis.CONFIG;
  });
}

const custom = {
  kind: "item",
  path: "system.count",
  label: "Credit",
  match: { type: "source", value: "Item.credit" },
  visible: false,
};

for (const [id, length, enabled] of [
  ["dnd5e", 1, true],
  ["pf2e", 4, true],
  ["sf2e", 2, true],
  ["TheWitcherTRPG", 1, false],
  ["unknown", 0, true],
]) {
  test(id + " implements the same currency profile and supports explicit GM choices", (context) => {
    const settings = {};

    environment(context, id, settings);

    const profile = currencySystem();

    assert.equal(profile.definitions.length, length);
    assert.deepEqual(Object.keys(currencyProvider(id)), Object.keys(currencyProvider("unknown")));
    assert.equal(profile.conversions, enabled);
    assert.equal(profile.allowChange, enabled);
    assert.equal(profile.itemCoin({ unit: "gp" }), null);
    assert.equal(profile.icon(custom), null);
    assert.equal(currencySource(custom), "Item.credit");
    assert.equal(
      currencySource({ ...custom, match: { type: "owned", value: "abcdefghijklmnop" } }),
      null,
    );
    assert.equal(currencySource(gold), id === "pf2e" ? source : null);
    assert.equal(currencyVisible(custom), false);
    settings.paymentCurrencies = {
      definitions: [custom],
      reporting: { conversions: false, allowChange: false },
    };
    assert.deepEqual(configuredCurrencyDefinitions(), [custom]);
    assert.equal(reportingSettings().conversions, false);
    assert.equal(reportingSettings().allowChange, false);
    assert.equal(reportingSettings().choices[0].uuid, "Item.credit");
  });
}

test("PF2e grants and copies use a stable source independent of rates, names and selector order", (context) => {
  environment(context, "pf2e");

  const profile = currencySystem();
  const choices = catalogCurrencyChoices();
  const entry = choices.get(tenderKey(gold));
  const snapshot = {
    version: 7,
    lines: [],
    rewards: [{ kind: "currency", sourceId: source, label: "old label", amount: 3 }],
  };

  assert.equal(profile.currency(gold).uuid, source);
  assert.equal(profile.currency(gold).rate, "");
  assert.equal(entry.sourceId, source);
  assert.equal(profile.itemCoin({ isCoinage: true, unit: "gp" }), "gp");
  assert.equal(currencyTenders().get(entry.id).sourceId, undefined);
  assert.deepEqual(copyQuote(snapshot, [], choices).rewardSelections, [
    { tenderId: entry.id, amount: 3 },
  ]);
  assert.deepEqual(copyQuote(snapshot, [], new Map()).rewardSelections, [
    { uuid: source, amount: 3 },
  ]);
  assert.equal(currencySource({ ...gold, match: { type: "pf2eCoin", value: "bad" } }), null);
  assert.equal(
    profile.icon(gold),
    "systems/pf2e/icons/equipment/treasure/currency/gold-pieces.webp",
  );
});

test("D&D fills only configured Actor denominations and leaves missing data unavailable", (context) => {
  environment(context, "dnd5e");

  const actor = {
    system: { currency: { gp: 0, unknown: 0 } },
    toObject: () => ({ system: { currency: {} } }),
  };

  assert.deepEqual(currencySystem().actorSource(actor).system.currency, { gp: 0 });
  delete globalThis.CONFIG.DND5E;
  assert.deepEqual(currencySystem().definitions, []);
  assert.deepEqual(currencySystem().actorSource(actor).system.currency, {});
});

test("An unregistered system preserves legacy Actor settings, including an explicit empty replacement", (context) => {
  const settings = { actorCurrency: { path: "system.money", label: "Credits" } };

  environment(context, "other", settings);
  assert.deepEqual(configuredCurrencyDefinitions(), [{ kind: "actor", ...settings.actorCurrency }]);
  settings.paymentCurrencies = { definitions: [] };
  assert.deepEqual(configuredCurrencyDefinitions(), []);
  settings.paymentCurrencies = { definitions: [gold] };
  assert.deepEqual(configuredCurrencyDefinitions(), [gold]);
  assert.equal(currencySource(gold), null);
});

test("PF2e Item validation and cleanup apply only to that provider and only to grant copies", () => {
  const pf2e = currencyProvider("pf2e");
  const fallback = currencyProvider("unknown");
  const kit = { type: "kit", system: {}, createGrantedItems() {} };
  const flags = { pf2e: { grantedBy: "old", itemGrants: ["link"], other: 1 } };
  const clone = structuredClone({ flags });

  assert.equal(pf2e.allowsItem(kit), false);
  assert.equal(pf2e.allowsItem({ type: "class", system: {} }), false);
  assert.equal(pf2e.allowsItem({ type: "feat", system: { rules: [{ key: "GrantItem" }] } }), false);
  assert.equal(pf2e.supportsEffects, false);
  assert.equal(pf2e.canGrant({ checkItemValidity: () => false }, kit), false);
  assert.equal(fallback.supportsEffects, true);
  assert.equal(fallback.allowsItem(kit), true);
  fallback.cleanItem(clone);
  assert.deepEqual(clone.flags, flags);
  pf2e.cleanItem(clone);
  assert.deepEqual(clone.flags, { pf2e: { other: 1 } });
  assert.equal(flags.pf2e.grantedBy, "old");
});
