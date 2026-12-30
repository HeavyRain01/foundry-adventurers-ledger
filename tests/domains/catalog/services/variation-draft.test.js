import assert from "node:assert/strict";
import test from "node:test";
import { variationDraftError } from "../../../../scripts/domains/catalog/services/variation-draft-core.js";

const parameters = [
  { type: "inlineRoll", name: "count" },
  { type: "item", name: "goods" },
];
const saved = [{ terms: { price: [{ parameter: "count", itemInput: "goods" }] } }];

test("variation validation uses saved terms until a draft replaces them", () => {
  assert.equal(variationDraftError(null, parameters, saved), undefined);
  assert.equal(variationDraftError(null, [], saved), "VariationInvalidTerms");
  assert.equal(variationDraftError({ next: [] }, [], saved), undefined);
});

test("variation validation preserves earlier errors and checks reward input types", () => {
  const next = [{ terms: { rewards: [{ itemInput: "count" }] } }];

  assert.equal(variationDraftError({ next }, parameters), "VariationInvalidTerms");
  assert.equal(variationDraftError({ next, error: "existing" }, parameters), "existing");
});
