import test from "node:test";
import assert from "node:assert/strict";
import { estimatedAmount, rollAverage, rollAverages } from "../../scripts/core/roll-estimate.js";
import { resolvedRollInvoice } from "../../scripts/domains/transactions/issuance/roll-delivery-core.js";

test("Ordinary dice, independent groups and constant modifiers have deterministic means", () => {
  for (const [source, expected] of [
    ["2d6", 7],
    ["1d4", 2.5],
    ["D8 + 1", 5.5],
    ["2 * (1d6 + 1d4) - 1", 11],
    ["2d8 / (2 + 1)", 3],
    ["2d6 - d6", 3.5],
    ["1d1 - 1", 0],
  ])
    assert.equal(rollAverage(source), expected);
});

test("Unsupported or malformed rolls stay pending without obscuring other means", () => {
  for (const formula of ["", null, "d0", "2d6kh1", "1d20r1", "1d4 / d6", "1d4/0", "1d4+", "@x"])
    assert.equal(rollAverage(formula), null);
  const rolls = rollAverages([
    { name: "skill", formula: "2d20kh1" },
    { name: "bonus", formula: "2d6" },
  ]);
  assert.deepEqual(rolls, { bonus: 7 });
  const context = { rolls, inputs: {} };
  assert.equal(estimatedAmount({ name: "skill" }, 0, context), null);
  assert.equal(estimatedAmount({ expression: "@bonus + @skill" }, 0, context), null);
  assert.equal(estimatedAmount({ expression: "@bonus + @missing" }, 0, context), null);
  assert.equal(estimatedAmount({ name: "bonus" }, 0, context), 7);
});

test("Estimates use fractional averages before destination rounding, adjustment and count", () => {
  const inputs = { parcels: 4, bonus: "{{bonus}}" };
  const context = { inputs, rolls: { bonus: 7, extra: 2.5 } };
  const expression = "(@parcels + @bonus) / 2";
  assert.equal(estimatedAmount({ expression }, 0, context), 6);
  assert.equal(estimatedAmount({ expression }, 2, context), 5.5);
  assert.equal(estimatedAmount({ expression, steps: [-20, 100] }, 0, context), 10);
  assert.equal(estimatedAmount({ expression: "@extra * 2" }, 0, context), 5);
  assert.equal(estimatedAmount({ name: "extra" }, 0, context), 3);
  assert.equal(estimatedAmount({ name: "extra" }, 2, context), 2.5);
  assert.equal(estimatedAmount({ expression: "@bonus / (@parcels - 4)" }, 0, context), null);
  assert.equal(estimatedAmount({ name: "extra", steps: [-99] }, 0, context), 0);
});

test("Previewing a roll leaves the actual delivery plan and roll untouched", () => {
  const formulas = [{ name: "bonus", formula: "2d6" }];
  const charge = { name: "bonus", tender: { kind: "actor", path: "system.gold", label: "Gold" } };
  const catalog = { inputs: {}, rollPlan: { formulas, charges: [charge] } };
  const snapshot = { catalog, lines: [], description: "Cost {{bonus}}" };
  const before = structuredClone(snapshot);
  const context = { inputs: catalog.inputs, rolls: rollAverages(formulas) };
  assert.equal(estimatedAmount(charge, 0, context), 7);
  assert.deepEqual(snapshot, before);
  const invoice = resolvedRollInvoice(snapshot, { bonus: 9 });
  assert.equal(invoice.lines[0].amount, 9);
  assert.equal(invoice.description, "Cost 9");
});
