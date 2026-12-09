import assert from "node:assert/strict";
import { test } from "node:test";
import { resolvedRollInvoice } from "../../scripts/invoices/roll-delivery-core.js";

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
