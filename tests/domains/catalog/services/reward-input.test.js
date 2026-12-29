import assert from "node:assert/strict";
import test from "node:test";
import { createCatalogService } from "../../../../scripts/domains/transactions/quotes/catalog-service.js";
import {
  rewardTerm,
  validRewardTerm,
} from "../../../../scripts/domains/catalog/services/reward-terms-core.js";
import {
  changedTerms,
  editedTerms,
} from "../../../../scripts/domains/transactions/quotes/quote-edits-core.js";

const parameters = [
  { name: "parcels", type: "number" },
  { name: "note", type: "text" },
];
const tenders = new Map([
  ["gold", { id: "gp", precision: 2 }],
  ["silver", { id: "sp", precision: 2 }],
]);
const reference = { tenderId: "silver", parameter: "parcels" };
const fields = {
  serviceId: "courier",
  completeTerms: true,
  selections: [{ tenderId: "gold", amount: "@parcels" }],
  rewardSelections: [{ tenderId: "silver", amount: "@parcels" }],
};

test("currency and item rewards can refer to a named Number input", () => {
  assert.deepEqual(rewardTerm(fields.rewardSelections[0]), reference);
  assert.ok(validRewardTerm(reference, parameters, tenders));
  for (const parameter of ["", "note", "unknown"])
    assert.equal(validRewardTerm({ ...reference, parameter }, parameters, tenders), false);
  assert.equal(
    validRewardTerm(
      rewardTerm({ uuid: "Item.test.ActiveEffect.test", amount: "@parcels" }),
      parameters,
      tenders,
    ),
    false,
  );
  assert.ok(validRewardTerm({ tenderId: "silver", amount: "0.25" }, parameters, tenders));
  assert.equal(validRewardTerm({ uuid: "Item.test", amount: "0.25" }, parameters, tenders), false);
});

function fixture() {
  const terms = {
    source: { type: "text", text: "Deliver" },
    price: [{ tender: "gold", parameter: "parcels" }],
    rewards: [{ ...reference }],
  };
  const entry = { kind: "service", id: "courier", name: "Courier", parameters, terms };
  const service = createCatalogService(
    { list: () => [entry], tenders: () => tenders },
    {
      preview: (details) => ({ snapshot: structuredClone(details) }),
      issue: (_, snapshot) => snapshot,
    },
  );

  return { terms, service };
}

test("quotes preserve symbolic rewards until preview and issue concrete amounts", async () => {
  const { terms, service } = fixture();

  assert.deepEqual(changedTerms(terms, editedTerms(fields)), { price: false, rewards: false });

  const preview = (parcels) => service.preview(fields, { parcels, note: "rush" });

  for (const amount of ["", "0", "-1", "1.5"]) assert.ok((await preview(amount)).error);

  const first = await preview("3");

  assert.deepEqual(first.details.rewardSelections, [{ tenderId: "sp", amount: 3 }]);

  const next = await preview("4");
  const issued = await service.issue(next);

  terms.rewards = [];
  assert.deepEqual(issued.selections, [{ tenderId: "gp", amount: 4 }]);
  assert.deepEqual(issued.rewardSelections, [{ tenderId: "sp", amount: 4 }]);
  assert.deepEqual(issued.catalog.changedTerms, { price: false, rewards: false });
});

test("reward-only quotes reject stale and nonnumeric input names", async () => {
  const { terms, service } = fixture();

  terms.price = [];
  for (const parameter of ["note", "removed"]) {
    terms.rewards = [{ ...reference, parameter }];

    const result = await service.preview({ serviceId: "courier" }, { parcels: "2", note: "2" });

    assert.equal(result.error, "InvalidRewardInput");
  }
});
