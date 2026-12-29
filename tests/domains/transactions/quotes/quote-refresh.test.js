import test from "node:test";
import assert from "node:assert/strict";
import { refreshedTerms } from "../../../../scripts/domains/transactions/quotes/quote-edits-core.js";

test("refresh reloads untouched amounts beside manual changes, additions and removals", () => {
  const price = (gold, silver) => [
    { tender: "gp", amount: gold },
    { tender: "sp", amount: silver },
  ];
  const previous = { price: price(8, 2), rewards: [{ uuid: "Item.a", amount: 1 }] };
  const draft = {
    selections: [
      { tenderId: "gp", amount: 10 },
      { tenderId: "sp", amount: 2 },
    ],
    rewardSelections: [{ uuid: "Item.b", amount: 2 }],
  };
  const latest = {
    price: price(12, 5),
    rewards: [
      { uuid: "Item.a", amount: 2 },
      { uuid: "Item.c", amount: 3 },
    ],
  };

  assert.deepEqual(refreshedTerms(previous, draft, latest), {
    price: price(10, 5),
    rewards: [
      { uuid: "Item.c", amount: 3 },
      { uuid: "Item.b", amount: 2 },
    ],
  });
});
