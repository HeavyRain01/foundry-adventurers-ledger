import assert from "node:assert/strict";
import test from "node:test";
import {
  changedTerms,
  editedTerms,
} from "../../../../scripts/domains/transactions/quotes/quote-edits-core.js";
import { createCatalogService } from "../../../../scripts/domains/transactions/quotes/catalog-service.js";

test("Service edits compare formulas before resolution and preserve explicit removals", async () => {
  const terms = serviceTerms();
  const draft = { selections: [{ tenderId: "gp", amount: "@roll" }], rewardSelections: [] };

  assert.deepEqual(changedTerms(terms, editedTerms(draft)), { price: false, rewards: true });

  const service = {
    id: "s",
    kind: "service",
    name: "Courier",
    terms,
    parameters: [{ name: "roll", type: "inlineRoll", formula: "1d6" }],
  };
  const catalog = createCatalogService(
    { list: () => [service], tenders: () => new Map([["gp", "gold"]]) },
    { preview: async (details) => ({ snapshot: details }) },
  );
  const { details } = await catalog.preview(
    {
      serviceId: "s",
      completeTerms: true,
      selections: [],
      rewardSelections: [{ uuid: "Item.x", amount: "1" }],
    },
    {},
  );

  assert.deepEqual(details.catalog.changedTerms, { price: true, rewards: false });
  assert.deepEqual(details.catalog.rollPlan.charges, []);
  assert.deepEqual(details.selections, []);
  assert.equal(details.rewardSelections.length, 1);
  assert.equal(service.terms.price.length, 1);
});

function serviceTerms() {
  const terms = {
    price: [{ tender: "gp", parameter: "roll" }],
    rewards: [{ uuid: "Item.x", amount: 1 }],
    source: { type: "text", text: "Delivery" },
  };

  return terms;
}
