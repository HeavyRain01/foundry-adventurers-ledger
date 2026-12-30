import test from "node:test";
import assert from "node:assert/strict";
import { formulaRows } from "../../../../scripts/ui/compose/guided/guided-formulas-core.js";
import { presentedCatalog } from "../../../../scripts/domains/transactions/settlement/reward-visibility-core.js";
import { reviewRolls } from "../../../../scripts/ui/compose/quotes/roll-preview.js";

const columns = [
  { calculations: [{ name: "Gold", formula: "@count * 3", steps: [-20, 100], result: 24 }] },
  {
    calculations: [
      { name: "Receipt", formula: "(@count + @bonus) / 2", steps: [], result: "At delivery" },
    ],
  },
];
const fields = [
  { name: "count", value: "5", description: true },
  { name: "bonus", formula: "2d6 + 1", value: "2d6 + 1 · At delivery" },
  { name: "route", value: "Market Gate", description: true },
];

test("Guided traces substitute only input references and reuse the adjusted result", () => {
  const [gold, receipt, count, route] = formulaRows("inputs", columns, fields);

  assert.equal(gold.formula, "@count * 3");
  assert.equal(gold.substitution, "5 * 3");
  assert.equal(gold.adjustment, "-20% → +100%");
  assert.equal(gold.result, "24");
  assert.equal(receipt.substitution, "(5 + (2d6 + 1)) / 2");
  assert.equal(receipt.result, "At delivery");
  assert.equal(count.formula, "{{count}}");
  assert.equal(route.result, "Market Gate");
  assert.deepEqual(formulaRows("presentation", columns, fields), [count, route]);
  assert.deepEqual(formulaRows("delivery", columns, fields), []);
  assert.deepEqual(formulaRows("price", columns, fields), [gold]);
  assert.deepEqual(formulaRows("rewards", columns, fields), [receipt]);
});

test("Only the preview uses the mean while fixed rows remain exact", () => {
  const values = fields.map((field) => (field.formula ? { ...field, average: 8 } : field));
  const draft = structuredClone(columns);

  draft[1].calculations[0].result = "≈7";

  const [gold, receipt] = formulaRows("inputs", draft, values);

  assert.equal(gold.result, "24");
  assert.equal(receipt.substitution, "(5 + 8) / 2");
  assert.equal(receipt.result, "≈7");
  assert.equal(fields[1].formula, "2d6 + 1");
});

test("An incomplete formula hides the prior total and a negative input retains its sign", () => {
  const [missing] = formulaRows("price", columns, []);

  assert.equal(missing.substitution, "… * 3");
  assert.equal(missing.result, "…");

  const [negative] = formulaRows("price", columns, [{ name: "count", value: "-2" }]);

  assert.equal(negative.substitution, "(-2) * 3");
});

test("Review keeps a roll shared with a sealed reward pending without revealing its formula", (t) => {
  const old = { game: globalThis.game };

  t.after(() => Object.assign(globalThis, old));
  globalThis.game = { i18n: { localize: (key) => key } };

  const rollPlan = {
    formulas: [{ name: "hidden", formula: "2d10" }],
    charges: [
      { name: "hidden", tender: { precision: 0 } },
      { expression: "@hidden + 1", tender: { precision: 0 } },
    ],
    rewards: [{ name: "hidden", reward: { secret: true } }],
  };
  const snapshot = { catalog: { rollPlan, secretInputs: ["hidden"] } };
  const preview = reviewRolls(presentedCatalog({ snapshot }, true));

  assert.deepEqual(preview.formulas, []);
  for (const charge of preview.charges) {
    assert.match(charge.formula, /Adjust\.Delivery$/);
    assert.equal(charge.estimate, "");
  }
  assert.equal(preview.rewards[0].estimate, undefined);
});
