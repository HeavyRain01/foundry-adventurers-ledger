import assert from "node:assert/strict";
import { test } from "node:test";
import { planFulfillment, validRewardQuote } from "../../scripts/invoices/reward-core.js";

const bead = Object.freeze({
  label: "Amber bead",
  kind: "item",
  documentType: "Item",
  sourceId: "Item.bead",
  path: "system.quantity",
  lootTableUuid: "RollTable.cache",
  amount: 2,
});

function plan(rewards) {
  let id = 0;
  return planFulfillment({}, { steps: [] }, rewards, () => ++id, true);
}

test("rolled stacks use the first snapshot index and leave fixed and same-name sources separate", () => {
  const rewards = Object.freeze([
    bead,
    { ...bead, lootTableUuid: undefined },
    { ...bead, sourceId: "Item.other" },
    { ...bead, lootTableUuid: "RollTable.second", amount: 3 },
    bead,
  ]);
  const { steps } = plan(rewards);
  assert.deepEqual(
    steps.map(({ rewardIndex, documentId, after }) => [rewardIndex, documentId, after]),
    [
      [0, 1, 7],
      [1, 2, 2],
      [2, 3, 2],
    ],
  );
  assert.deepEqual(plan(rewards).steps, steps);
});

test("individual and quantity-less loot creates one document per copy", () => {
  for (const line of [
    { ...bead, individual: true },
    { ...bead, path: null },
  ]) {
    const { steps } = plan([line, line]);
    assert.deepEqual(
      steps.map((step) => step.rewardIndex),
      [0, 0, 1, 1],
    );
    assert.ok(steps.every((step) => step.after === 1));
  }
});

test("unsafe stack totals fail at issue and before charging for an existing invoice", () => {
  const rewards = [bead, { ...bead, amount: Number.MAX_SAFE_INTEGER }];
  assert.equal(validRewardQuote(rewards), false);
  assert.deepEqual(plan(rewards), { status: "invalidReward" });
});
