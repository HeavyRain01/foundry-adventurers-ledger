import test from "node:test";
import assert from "node:assert/strict";
import { inputDestinations } from "../../../../scripts/ui/compose/guided/guided-inputs-core.js";
import { editedTerms } from "../../../../scripts/domains/transactions/quotes/quote-edits-core.js";

test("Guided input destinations include whole references and Item sources on both sides", () => {
  const terms = editedTerms({
    selections: [{ itemInput: "seal", amount: "(@count + @bonus_2) / 2" }],
    rewardSelections: [
      { itemInput: "seal", amount: "@count" },
      { amount: "@countExtra * @countExtra" },
    ],
  });
  const result = inputDestinations(terms, "<p>{{note}} {{countExtra}} {{route}} {{seal}}</p>");

  assert.deepEqual([...result.price], ["seal", "count", "bonus_2"]);
  assert.deepEqual([...result.rewards], ["seal", "count", "countExtra"]);
  assert.deepEqual([...result.description], ["note", "countExtra", "route", "seal"]);
});

test("Replacing an amount or deleting a description token removes its destination", () => {
  const terms = { price: [{ parameter: "count" }], rewards: [] };

  assert.ok(inputDestinations(terms, "{{count}}").description.has("count"));
  terms.price[0] = { amount: 4 };

  const { price, rewards, description } = inputDestinations(terms, "count {{counter}}");

  assert.equal(price.size + rewards.size, 0);
  assert.equal(description.has("count"), false);
});
