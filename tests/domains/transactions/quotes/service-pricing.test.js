import test from "node:test";
import assert from "node:assert/strict";
import { prepareRollTerms } from "../../../../scripts/domains/transactions/quotes/roll-quote-core.js";

const tenders = new Map([
  ["gold", { id: "gp", precision: 0 }],
  ["credit", { id: "cr", precision: 2 }],
]);
const terms = {
  price: [
    { tender: "gold", amount: 5 },
    { tender: "credit", amount: 0.03 },
    { item: { name: "Ticket" }, amount: 1 },
  ],
  rewards: [
    { tenderId: "gold", amount: 2 },
    { uuid: "Item.sword", amount: 1 },
  ],
};

test("Service pricing scales each adjusted charge once and preserves the group rewards", () => {
  const preview = (settings) => prepareRollTerms(terms, [], {}, tenders, settings);
  const base = preview();
  const group = preview({ priceCount: 5 });

  assert.deepEqual(
    group.selections.map((row) => row.amount),
    [25, 0.15, 5],
  );
  assert.deepEqual(group.rewardSelections, base.rewardSelections);

  const adjusted = preview({ priceCount: 5, quote: { price: { percent: -50 } } });

  assert.deepEqual(
    adjusted.selections.map((row) => row.amount),
    [15, 0.1, 5],
  );
  assert.deepEqual(preview(), base);
});

test("per-Actor prices scale expressions and reject malformed or unsafe quantities", () => {
  const source = { price: [{ tender: "gold", expression: "2+3" }] };
  const price = (priceCount) => prepareRollTerms(source, [], {}, tenders, { priceCount });

  assert.deepEqual(price(3).selections, [{ tenderId: "gp", amount: 15 }]);
  for (const quantity of [-1, 0, 1.5, NaN, Number.MAX_SAFE_INTEGER])
    assert.equal(price(quantity).error, "CatalogInvalidQuantity");
});
