import assert from "node:assert/strict";
import test from "node:test";
import {
  confirmedPayments,
  confirmedRewards,
  groupedAmounts,
  groupIdentity,
} from "../../../../scripts/domains/reporting/statistics/statistics-core.js";
import { categoryColor, suggestCategoryColor } from "../../../../scripts/core/category-color.js";

const snapshot = {
  version: 7,
  category: { id: "guild" },
  catalog: { categories: [{ id: "other" }] },
  lines: [{ kind: "actor", label: "Gold", path: "system.currency.gp", amount: 12 }],
};

test("confirmed installments use their payment dates and one issued category", () => {
  const events = [
    { type: "partiallyFulfilled" },
    { type: "paymentRejected", worldSeconds: 10 },
    { type: "partiallyFulfilled", worldSeconds: 0 },
    { type: "fulfilled", gameTime: { worldSeconds: 123 } },
  ];
  const rows = confirmedPayments([
    {
      snapshot,
      history: { version: 1, events },
      contributions: [{ amounts: [2] }, { amounts: [6] }, { amounts: [4] }],
    },
  ]);

  assert.deepEqual(
    rows.map((row) => [row.time, row.quantity]),
    [
      [0, 6n],
      [123, 4n],
    ],
  );
  assert.deepEqual(
    groupedAmounts(rows, (row) => groupIdentity(row, "category")).map((group) => [
      group.key,
      group.amount,
    ]),
    [["guild", 10n]],
  );
});
test("new categories select unused colors and a supplied custom color is preserved", () => {
  const used = [];

  for (let index = 0; index < 9; index++) {
    const color = suggestCategoryColor(used, () => 0.25);

    assert.ok(!used.some((entry) => entry.color === color));
    used.push({ color });
  }
  assert.equal(categoryColor({ color: "#428CEE" }), "#428cee");
});

test("grants count once on final fulfillment, keeping item sources distinct", () => {
  const rewards = ["Item.sourceA", "Item.sourceB"].map((sourceId) => ({
    kind: "item",
    sourceId,
    label: "Seal",
    amount: 2,
  }));
  const invoice = {
    snapshot: { ...snapshot, rewards },
    status: "paid",
    history: {
      version: 1,
      events: [
        { type: "partiallyFulfilled", worldSeconds: 0 },
        { type: "fulfilled", worldSeconds: 17 },
        { type: "fulfilled", worldSeconds: 18 },
      ],
    },
  };
  const rows = confirmedRewards([invoice, { ...invoice, status: "denied" }]);

  assert.deepEqual(
    rows.map((row) => [row.time, row.quantity]),
    [
      [17, 2n],
      [17, 2n],
    ],
  );
  assert.notEqual(rows[0].tender, rows[1].tender);
});
