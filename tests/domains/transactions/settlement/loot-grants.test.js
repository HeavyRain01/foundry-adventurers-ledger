import assert from "node:assert/strict";
import { test } from "node:test";
import {
  planPayment,
  resourceBalance,
} from "../../../../scripts/domains/transactions/settlement/payment-core.js";
import {
  planFulfillment,
  validRewardQuote,
} from "../../../../scripts/domains/transactions/settlement/reward-core.js";

const bead = Object.freeze({
  label: "Amber bead",
  kind: "item",
  documentType: "Item",
  sourceId: "Item.bead",
  path: "system.quantity",
  lootTableUuid: "RollTable.cache",
  amount: 2,
});

const loot = { ...bead, data: { type: "loot" } };
const direct = { ...loot, lootTableUuid: undefined };
const owned = {
  id: "owned",
  sourceId: bead.sourceId,
  quantityPath: bead.path,
  name: "Personal beads",
  source: { type: "loot", system: { quantity: "4" } },
};

function grant(inventory, rewards, amount = 0) {
  const state = { inventory };
  const price = {
    kind: "item",
    path: bead.path,
    amount,
    match: { type: "owned", value: owned.id },
  };
  const charge = planPayment(state, amount ? [price] : []);

  return planFulfillment(state, charge, rewards, () => "new", true).steps;
}

test("direct and rolled rewards credit only the first compatible source stack", () => {
  const inventory = [
    { ...owned, id: "other", name: bead.label, sourceId: "Item.other" },
    { ...owned, id: "container", hasContents: true },
    { ...owned, id: "wrong", source: { ...owned.source, type: "weapon" } },
    owned,
    { ...owned, id: "extra" },
  ];
  const steps = grant(inventory, [direct, loot, loot]);

  assert.equal(steps.length, 1);

  const [step] = steps;

  assert.equal(step.itemId, owned.id);
  assert.equal(step.before, 4);
  assert.equal(step.after, 10);
  assert.equal(resourceBalance(step, { inventory: [] }), null);
  assert.equal(resourceBalance(step, { inventory: [{ ...owned, sourceId: "Item.other" }] }), null);
});

test("direct grants recognize the frozen source flag and skip incompatible stacks", () => {
  const data = { type: "loot", flags: { core: { sourceId: owned.sourceId } } };
  const reward = { ...direct, sourceId: "Item.copy", data };

  assert.equal(grant([owned], [reward])[0].after, 6);
  assert.equal(grant([owned], [{ ...direct, individual: true }])[0].kind, "create");
  assert.equal(grant([{ ...owned, sourceId: null }], [direct])[0].kind, "create");
});

test("credit the post-payment balance or skip a fully consumed stack", () => {
  const steps = grant([owned], [loot], 2);

  assert.deepEqual(
    steps.map(({ before, after }) => [before, after]),
    [
      [4, 2],
      [2, 4],
    ],
  );
  assert.equal(grant([owned], [loot], 4)[1].kind, "create");

  const spare = { ...owned, id: "spare" };

  assert.equal(grant([owned, spare], [loot], 4)[1].itemId, spare.id);
});

function plan(rewards) {
  let id = 0;

  return planFulfillment({}, { steps: [] }, rewards, () => ++id, true);
}

test("direct and rolled stacks share the first index and keep same-name sources separate", () => {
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
      [0, 1, 9],
      [2, 2, 2],
    ],
  );
  assert.deepEqual(plan(rewards).steps, steps);
});

test("direct rewards first create one stack with matching rolls", () => {
  const { steps } = plan([direct, loot, direct, loot]);

  assert.equal(steps.length, 1);
  assert.equal(steps[0].rewardIndex, 0);
  assert.equal(steps[0].after, 8);
});

test("public and secret direct grants create a single stack or credit one existing stack", () => {
  const rewards = [direct, { ...direct, secret: true, amount: 3 }, direct];
  const { steps } = plan(rewards);

  assert.equal(steps.length, 1);
  assert.equal(steps[0].after, 7);

  const credits = grant([owned], rewards);

  assert.equal(credits.length, 1);
  assert.equal(credits[0].after, 11);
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
