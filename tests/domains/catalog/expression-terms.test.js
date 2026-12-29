import test from "node:test";
import assert from "node:assert/strict";
import { parseTerms } from "../../../scripts/domains/catalog/catalog-terms-core.js";
import {
  rewardTerm,
  validRewardTerm,
} from "../../../scripts/domains/catalog/services/reward-terms-core.js";
import {
  editedTerms,
  changedTerms,
} from "../../../scripts/domains/transactions/quotes/quote-edits-core.js";
import { prepareRollTerms } from "../../../scripts/domains/transactions/quotes/roll-quote-core.js";
import {
  freezeRollTerms,
  resolvedRollInvoice,
} from "../../../scripts/domains/transactions/issuance/roll-delivery-core.js";

const parameters = [
  { name: "days", type: "number" },
  { name: "share", type: "inlineRoll", formula: "1d6" },
];
const tenders = new Map([["coin", { id: "crown", precision: 2 }]]);
const inputs = { days: 3, share: "{{share}}" };

test("saved service expressions survive editing and calculate before issuance", () => {
  const row = { quantity: "5 * @days", tender: "coin", precision: 2 };
  const terms = parseTerms({}, [row], parameters, false);
  const reward = { tenderId: "coin", amount: "@days / 8" };

  terms.rewards = [rewardTerm(reward)];
  assert.ok(validRewardTerm(terms.rewards[0], parameters, tenders));

  const edited = editedTerms({
    selections: [{ tenderId: "coin", amount: row.quantity }],
    rewardSelections: [reward],
  });

  assert.deepEqual(changedTerms(terms, edited), { price: false, rewards: false });

  const prepared = prepareRollTerms(edited, parameters, inputs, tenders);

  assert.deepEqual(prepared.selections, [{ tenderId: "crown", amount: 15 }]);
  assert.deepEqual(prepared.rewardSelections, [{ tenderId: "crown", amount: 0.38 }]);
});

test("roll-dependent charges and rewards share one result and respect corrections", () => {
  const terms = {
    price: [{ tender: "coin", expression: "@days / @share" }],
    rewards: [{ uuid: "Item.pack", expression: "(@days + @share) / 2" }],
  };
  const { rollPlan } = prepareRollTerms(terms, parameters, inputs, tenders);
  const currency = { kind: "actor", path: "system.currency.crown", precision: 2 };
  const catalog = freezeRollTerms({ inputs, rollPlan }, new Map([["crown", currency]]), [
    { kind: "item", amount: 1, data: {} },
  ]);
  const snapshot = { catalog, lines: [], description: "Share {{share}}" };

  assert.equal(resolvedRollInvoice(snapshot, { share: 0 }), null);

  const corrected = resolvedRollInvoice(snapshot, { share: 0 }, { share: 4 });

  assert.equal(corrected.lines[0].amount, 0.75);
  assert.equal(corrected.rewards[0].amount, 4);
  assert.equal(corrected.description, "Share 4");
  assert.deepEqual(corrected.catalog.rolls, { share: 0 });
});
