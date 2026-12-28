import assert from "node:assert/strict";
import { test } from "node:test";
import {
  confirmedPayments,
  confirmedRewards,
  groupedAmounts,
  groupIdentity,
} from "../../../../scripts/domains/reporting/statistics/statistics-core.js";

function recorded(rows) {
  return rows.map((row) => ({
    ...row,
    history: {
      version: 1,
      events:
        row.status === "paid" || row.contributions
          ? [
              {
                type: row.status === "paid" ? "fulfilled" : "partiallyFulfilled",
                timestamp: 1,
                worldSeconds: 1,
              },
            ]
          : [],
    },
  }));
}

const gp = { label: "Coin", kind: "actor", path: "system.currency.gp", amount: 5 };
const sp = { ...gp, path: "system.currency.sp", amount: 3 };
const voucher = {
  label: "Voucher",
  kind: "item",
  path: "system.quantity",
  match: { type: "source", value: "Item.voucher" },
  amount: 2,
};

test("statistics sum only paid tender units including legacy prices", () => {
  const paid = { status: "paid", snapshot: { version: 3, lines: [gp, sp, voucher] } };
  const legacy = { status: "paid", snapshot: { version: 1, price: { ...gp, amount: 7 } } };
  const configured = {
    ...paid,
    snapshot: { version: 3, lines: [{ ...voucher, unit: "currency" }] },
  };
  const records = recorded([
    paid,
    legacy,
    { ...paid, status: "denied" },
    { ...paid, status: "processing" },
    configured,
  ]);
  const totals = groupedAmounts(confirmedPayments(records), (row) => row.tender);

  assert.deepEqual(
    totals.map(({ row: { line }, amount }) => [
      line.match?.value ?? line.path,
      line.kind === "actor" || line.unit === "currency",
      amount,
    ]),
    [
      ["system.currency.gp", true, 12n],
      ["system.currency.sp", true, 3n],
      ["Item.voucher", false, 2n],
      ["Item.voucher", true, 2n],
    ],
  );
});

test("statistics total fulfilled rewards separately from charges and exclude uncertain grants", () => {
  const effect = {
    kind: "effect",
    label: "Blessing",
    sourceId: "Actor.vendor.ActiveEffect.blessing",
    amount: 1,
  };
  const snapshot = { version: 5, lines: [gp], rewards: [{ ...gp, amount: 2 }, effect] };
  const records = recorded([
    { status: "paid", snapshot },
    { status: "processing", snapshot },
  ]);

  assert.equal(confirmedPayments(records)[0].quantity, 5n);
  assert.deepEqual(
    confirmedRewards(records).map(({ line, quantity }) => [
      line.kind === "actor" ? "currency" : line.kind,
      quantity,
    ]),
    [
      ["currency", 2n],
      ["effect", 1n],
    ],
  );
});

test("category totals use confirmed amounts and the single issued category without combining denominations", () => {
  const categories = [
    { id: "food", name: "Meals" },
    { id: "travel", name: "Travel" },
  ];
  const snapshot = {
    version: 7,
    rewardRelease: "onFulfillment",
    lines: [gp, sp],
    catalog: { categories },
  };
  const records = recorded([
    { status: "denied", snapshot, contributions: [{ amounts: [2, 1] }] },
    { status: "pending", snapshot },
    { status: "paid", snapshot: { version: 1, price: gp } },
  ]);
  const totals = groupedAmounts(confirmedPayments(records), (row) =>
    [row.line.path, groupIdentity(row, "category")].join("/"),
  );

  assert.deepEqual(
    totals.map(({ key, amount }) => [key, amount]),
    [
      ["system.currency.gp/", 5n],
      ["system.currency.gp/food", 2n],
      ["system.currency.sp/food", 1n],
    ],
  );
});
