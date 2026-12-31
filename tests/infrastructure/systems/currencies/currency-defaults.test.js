import assert from "node:assert/strict";
import { test } from "node:test";
import { configuredCurrencies } from "../../../../scripts/infrastructure/foundry/currency-setting.js";

function defaults(context, id, definitions) {
  globalThis.game = {
    system: { id, version: "20.0.0" },
    settings: { get: () => ({ definitions }) },
    i18n: { localize: (key) => key },
  };
  globalThis.CONFIG = {
    DND5E: {
      currencies: Object.fromEntries(
        ["pp", "gp", "ep", "sp", "cp"].map((unit) => [unit, { abbreviation: unit }]),
      ),
    },
    PF2E: { currencies: { gp: "Gold", pp: "Platinum", cp: "Copper", sp: "Silver" } },
  };
  context.after(() => {
    delete globalThis.game;
    delete globalThis.CONFIG;
  });

  return configuredCurrencies().map((currency) => currency.label);
}

test("dnd5e keeps the system order including electrum", (context) => {
  assert.deepEqual(defaults(context, "dnd5e"), ["pp", "gp", "ep", "sp", "cp"]);
});

test("pf2e starts with platinum and ends with copper", (context) => {
  assert.deepEqual(defaults(context, "pf2e"), ["Platinum", "Gold", "Silver", "Copper"]);
});

test("saved order overrides the system defaults", (context) => {
  const saved = ["cp", "pp"].map((label) => ({
    kind: "actor",
    path: "system.currency." + label,
    label,
  }));

  assert.deepEqual(defaults(context, "dnd5e", saved), ["cp", "pp"]);
});
