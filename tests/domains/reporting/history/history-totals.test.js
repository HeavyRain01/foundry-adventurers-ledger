import assert from "node:assert/strict";
import test from "node:test";
import { historyTotals } from "../../../../scripts/domains/reporting/history/history-totals-core.js";
import { receiptRows } from "../../../../scripts/domains/reporting/history/history-receipts-core.js";

const coin = { kind: "actor", path: "system.gold", precision: 2, amount: 0.1 };
const snapshot = {
  actorId: "one",
  actorName: "One",
  recipientId: "Jo",
  lines: [coin],
  rewards: [{ ...coin, secret: true }],
};

test("group totals retain fraction precision, mask sealed rewards and exclude declined balances", () => {
  const rows = [
    { snapshot, status: "pending" },
    { snapshot, status: "denied" },
    { snapshot, status: "paid" },
  ];
  const before = structuredClone(rows);
  const own = historyTotals(rows, false);
  const all = historyTotals(rows, true);
  const amounts = (map) => [...map.values()].map(({ amount }) => amount);

  assert.deepEqual(amounts(own.price), ["0.3"]);
  assert.deepEqual(amounts(own.paid), ["0.1"]);
  assert.deepEqual(amounts(own.remaining), ["0.1"]);
  assert.deepEqual(amounts(own.rewards), [2n, "0.1"]);
  assert.deepEqual(amounts(all.rewards), ["0.3"]);
  assert.deepEqual(rows, before);
});

test("shared and individual receipt rows are limited to the intended viewer", () => {
  const viewer = { id: "Jo", isGM: false };
  const shares = [snapshot, { ...snapshot, actorId: "two", recipientId: "Sam" }];
  const receipts = shares.map(({ actorId }) => ({ actorId, receipt: { actorId } }));
  const shared = { shares, receipts, status: "paid" };
  const row = { snapshot, status: "paid", payment: receipts[0] };

  assert.equal(receiptRows(row, viewer).length, 1);
  assert.deepEqual(receiptRows(row, { id: "Sam", isGM: false }), []);
  assert.deepEqual(
    receiptRows({ shared }, viewer).map((item) => item.actorId),
    ["one"],
  );
  assert.equal(receiptRows({ shared }, { id: "GM", isGM: true }).length, 2);
  assert.deepEqual(receiptRows({ shared: { ...shared, status: "review" } }, viewer), []);
});
