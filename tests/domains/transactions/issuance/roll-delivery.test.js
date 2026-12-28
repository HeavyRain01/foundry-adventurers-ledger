import assert from "node:assert/strict";
import { test } from "node:test";
import { resolvedRollInvoice } from "../../../../scripts/domains/transactions/issuance/roll-delivery-core.js";

function meal(precision) {
  const tender = { kind: "actor", label: "Crowns", path: "system.currency.crowns", precision };

  return {
    description: "Meal {{meal}} costs {{meal}}.",
    lines: [{ ...tender, amount: 2 }],
    catalog: {
      inputs: {},
      rollPlan: {
        formulas: [{ name: "meal", formula: "1d6" }],
        charges: [{ name: "meal", tender }],
      },
    },
  };
}

test("delivery preserves each invalid roll and applies a correction at the tender precision", () => {
  for (const rolled of [0, -1, 0.5]) {
    const snapshot = meal(0);

    assert.equal(resolvedRollInvoice(snapshot, { meal: rolled }), null);

    const resolved = resolvedRollInvoice(snapshot, { meal: rolled }, { meal: 3 });

    assert.equal(resolved.lines[0].amount, 5);
    assert.equal(resolved.description, "Meal 3 costs 3.");
    assert.equal(resolved.catalog.rolls.meal, rolled);
    assert.equal(snapshot.lines[0].amount, 2);
  }
  assert.equal(resolvedRollInvoice(meal(2), { meal: 0.125 }), null);
  assert.equal(resolvedRollInvoice(meal(2), { meal: 0.12 }).lines[0].amount, 2.12);
});

test("rolled rewards share a correction with charges and preserve fixed rewards", () => {
  const snapshot = meal(2);
  const reward = { kind: "actor", label: "Silver", path: "system.currency.sp" };

  snapshot.rewards = [{ ...reward, amount: 2 }];
  snapshot.catalog.rollPlan.rewards = [{ name: "meal", reward }];
  assert.equal(resolvedRollInvoice(snapshot, { meal: 0.5 }), null);

  const issued = resolvedRollInvoice(snapshot, { meal: 0.5 }, { meal: 3 });

  assert.equal(issued.lines[0].amount, 5);
  assert.deepEqual(issued.rewards, [
    { ...reward, amount: 2 },
    { ...reward, amount: 3 },
  ]);
  assert.equal(issued.catalog.rolls.meal, 0.5);
  assert.equal(issued.catalog.inputs.meal, 3);
  assert.equal(snapshot.rewards.length, 1);
  assert.equal(issued.catalog.rollPlan, undefined);
});

test("reward-only rolls enforce precision and document limits before delivery", () => {
  const snapshot = meal(2);

  snapshot.lines = [];

  const plan = snapshot.catalog.rollPlan;

  plan.charges = [];
  plan.rewards = [{ name: "meal", reward: { kind: "actor", label: "Crowns", precision: 2 } }];
  for (const meal of [0, -1, 0.001, null])
    assert.equal(resolvedRollInvoice(snapshot, { meal }), null);
  assert.equal(resolvedRollInvoice(snapshot, { meal: 0.25 }).rewards[0].amount, 0.25);
  plan.rewards[0].reward = { kind: "currency", individual: true, label: "Token" };
  assert.equal(resolvedRollInvoice(snapshot, { meal: 49 }), null);
  assert.equal(resolvedRollInvoice(snapshot, { meal: 48 }).rewards[0].amount, 48);
});
