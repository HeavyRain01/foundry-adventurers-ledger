import assert from "node:assert/strict";
import { test } from "node:test";
import {
  partyProblems,
  termProblems,
} from "../../../../../scripts/domains/transactions/shared/terms/shared-draft-core.js";
import {
  createSharedQuote,
  startingShares,
} from "../../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import { group } from "../shared-fixture.js";

test("shared composer identifies each conflicting party setting", () => {
  const { recipients } = group();

  assert.deepEqual(partyProblems([recipients[0], recipients[0]]), ["MoreActors", "DuplicateActor"]);
  assert.deepEqual(partyProblems(recipients), []);
});

test("shared composer reports incompatible terms independently", () => {
  const bill = group().quote;
  const rewards = [
    { kind: "effect", amount: 1, secret: true },
    { kind: "loot", amount: 2 },
  ];

  assert.deepEqual(termProblems(bill), []);
  assert.deepEqual(termProblems({}), ["MissingTransactionTerms"]);
  assert.deepEqual(termProblems({ ...bill, rewards: [{ kind: "currency", amount: 1 }] }), []);
  assert.deepEqual(termProblems({ ...bill, rewards, catalog: { rollPlan: {} } }), [
    "InvalidQuantity",
    "RandomLoot",
    "SecretLoot",
    "Effect",
  ]);
});

test("live portions and saved starting offers use the same precision and remainder", () => {
  const draft = group({ weights: [3, 1] });

  draft.recipients = draft.recipients.slice(0, 2);
  Object.assign(draft.quote.lines[0], { amount: 2.96, precision: 2 });

  const preview = startingShares(draft.quote, draft.recipients, draft.weights);

  assert.deepEqual(preview, [[2.22], [0.74]]);
  assert.deepEqual(
    createSharedQuote(draft).shares.map((row) => row.amounts),
    preview,
  );
  assert.equal(startingShares(draft.quote, draft.recipients, [0, 0]), null);
});
