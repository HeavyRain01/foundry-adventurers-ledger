import assert from "node:assert/strict";
import test from "node:test";
import { parseTerms } from "../../../../scripts/domains/catalog/catalog-terms-core.js";
import {
  rewardTerm,
  validRewardTerm,
} from "../../../../scripts/domains/catalog/services/reward-terms-core.js";
import { prepareRollTerms } from "../../../../scripts/domains/transactions/quotes/roll-quote-core.js";
import {
  freezeRollTerms,
  resolvedRollInvoice,
} from "../../../../scripts/domains/transactions/issuance/roll-delivery-core.js";

const parameters = [
  { name: "count", type: "number" },
  { name: "dice", type: "inlineRoll", formula: "1d4" },
  { name: "text", type: "text" },
];
const uuid = "Item.seal";
const item = {
  kind: "item",
  path: "system.quantity",
  label: "Seal",
  match: { type: "source", value: uuid },
};
const tenders = new Map();

function termsFor(quantity) {
  const terms = parseTerms({ sourceType: "text" }, [{ item, quantity }], parameters, true);
  const reward = rewardTerm({ uuid, amount: quantity });

  if (!terms || !validRewardTerm(reward, parameters, tenders)) return null;

  return { ...terms, rewards: [reward] };
}

test("Dropped items only accept whole counts and eligible Service references", () => {
  for (const value of ["0", "-1", "1.5", "@text", "@missing", "@"])
    assert.equal(termsFor(value), null);
  assert.deepEqual(termsFor("2").price, [{ item, amount: 2 }]);

  const terms = termsFor("@count");

  assert.equal(
    prepareRollTerms({ price: [{ item, parameter: "text" }] }, parameters, { text: "3" }, tenders)
      .error,
    "CatalogInvalidQuantity",
  );
  for (const count of [0, 1.5, -1]) {
    for (const side of ["price", "rewards"])
      assert.equal(
        prepareRollTerms({ [side]: terms[side] }, parameters, { count }, tenders).error,
        "CatalogInvalidQuantity",
      );
  }

  const quote = prepareRollTerms(terms, parameters, { count: 3 }, tenders);

  assert.deepEqual(quote.selections, [{ item, amount: 3 }]);
  assert.deepEqual(quote.rewardSelections, [{ uuid, amount: 3 }]);
});

test("One held roll can correct both item quantities without changing the saved sources", () => {
  const { rollPlan } = prepareRollTerms(termsFor("@dice"), parameters, {}, tenders);

  assert.deepEqual(rollPlan.rewards, [{ name: "dice", uuid }]);

  const reward = {
    kind: "item",
    label: "Seal",
    sourceId: uuid,
    path: null,
    data: { name: "Seal" },
  };
  const catalog = freezeRollTerms({ rollPlan }, tenders, [{ ...reward, amount: 1 }]);
  const snapshot = { description: "{{dice}} seals", lines: [], catalog };

  for (const dice of [0, 1.5, 49]) assert.equal(resolvedRollInvoice(snapshot, { dice }), null);

  const issued = resolvedRollInvoice(snapshot, { dice: 0 }, { dice: 3 });

  assert.deepEqual(issued.lines, [{ ...item, amount: 3 }]);
  assert.deepEqual(issued.rewards, [{ ...reward, amount: 3 }]);
  assert.equal(issued.description, "3 seals");
  assert.equal(snapshot.lines.length, 0);
  assert.equal(catalog.rollPlan.rewards[0].reward.amount, undefined);
});
