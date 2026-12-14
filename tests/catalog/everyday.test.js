import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { evaluateAmountExpression } from "../../scripts/core/amount-expression.js";

function read(name) {
  const file = new URL("../../examples/everyday/" + name + ".json", import.meta.url);
  return JSON.parse(readFileSync(file, "utf8"));
}

const preset = read("preset");

test("everyday catalog translations preserve descriptions and input tokens", () => {
  const english = read("lang/en");
  for (const [key, category] of Object.entries(preset.categories)) {
    assert.ok(english[key], key);
    assert.ok(!("starter" in category));
    if (category.description) assert.ok(english[category.description]);
  }
  const tokens = (text) => (text.match(/{{\w+}}/g) ?? []).sort();
  for (const language of preset.languages) {
    const dictionary = read("lang/" + language);
    assert.deepEqual(Object.keys(dictionary).sort(), Object.keys(english).sort());
    for (const [key, text] of Object.entries(dictionary)) {
      assert.ok(text.trim(), key);
      assert.deepEqual(tokens(text), tokens(english[key]), key);
    }
  }
});

test("everyday places, variations and rates reference existing content", () => {
  const english = read("lang/en");
  for (const [place, { links }] of Object.entries(preset.places)) {
    assert.ok(english[place]);
    for (const [key, link] of Object.entries(links)) {
      assert.ok(preset.services[key], key);
      for (const variation of Object.keys(link.variations ?? {}))
        assert.ok(preset.services[key].variations[variation]);
    }
  }
  for (const [key, service] of Object.entries(preset.services)) {
    assert.ok(preset.categories[service.category]);
    for (const [name, terms] of Object.entries({ [key]: service, ...service.variations })) {
      assert.ok(english[name] && english[terms.description], name);
      for (const field of [terms.price, terms.reward].filter(Boolean)) {
        const rate = field.expressionFrom ?? field.currencyFrom ?? field;
        for (const prices of Object.values(preset.prices)) assert.ok(prices[rate], rate);
      }
    }
  }
});

const expected = {
  dnd5e: [
    [3, "sp"],
    [15, "sp"],
    [24, "sp"],
  ],
  pf2e: [
    [9, "cp"],
    [3, "sp"],
    [24, "sp"],
  ],
  TheWitcherTRPG: [
    [24, "primary"],
    [48, "primary"],
    [108, "primary"],
  ],
  generic: [
    [6, "primary"],
    [15, "primary"],
    [30, "primary"],
  ],
};
test("three nights in each lodging tier, including a change of denomination", () => {
  const bed = preset.services.bed;
  const parameters = Object.entries(bed.inputs).map(([name, input]) => ({ name, ...input }));
  for (const [system, prices] of Object.entries(preset.prices)) {
    const totals = [bed.variations.shared, bed, bed.variations.room].map(({ price }) => {
      const [expression, currency] = prices[price.expressionFrom];
      const terms = evaluateAmountExpression(expression, { parameters, inputs: { nights: 3 } });
      return [terms.amount, currency];
    });
    assert.deepEqual(totals, expected[system]);
  }
});
