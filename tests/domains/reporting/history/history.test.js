import assert from "node:assert/strict";
import { test } from "node:test";
import { filterInvoices } from "../../../../scripts/domains/reporting/history/history-core.js";

test("history intersects stable IDs and status across identically named actors", () => {
  const first = {
    snapshot: { lines: [{ amount: 2 }], actorId: "first", actorName: "Cora", recipientId: "payer" },
    status: "paid",
  };
  const second = { ...first, snapshot: { ...first.snapshot, actorId: "second" } };
  const third = { ...first, status: "pending" };

  assert.deepEqual(filterInvoices([first, second, third], { actorId: "first", status: "paid" }), [
    first,
  ]);
  assert.deepEqual(
    filterInvoices([first, second, third], { actorId: "first", recipientId: "other" }),
    [],
  );
});

test("Payment issue filters the four failure reasons separately from insufficient resources", () => {
  const issues = ["ineligible", "invalidCurrency", "invalidContribution", "invalidReward"].map(
    (status) => ({ status, snapshot: {} }),
  );
  const shortage = { status: "insufficient", snapshot: {} };
  const invoices = [...issues, shortage];

  assert.deepEqual(filterInvoices(invoices, { status: "paymentIssue" }), issues);
  assert.deepEqual(filterInvoices(invoices, { status: "insufficient" }), [shortage]);
  assert.equal(filterInvoices(invoices, { status: "paymentIssue" }).length, 4);
});

test("completed History filters classify issued charges including legacy prices", () => {
  const legacy = { status: "paid", snapshot: { version: 1, price: { amount: 5 } } };
  const mixed = { status: "paid", snapshot: { lines: [{ amount: 1 }], rewards: [{ amount: 1 }] } };
  const reward = { status: "paid", snapshot: { lines: [], rewards: [{ amount: 1 }] } };
  const invoices = [legacy, reward, mixed];

  assert.deepEqual(filterInvoices(invoices, { status: "paid" }), [legacy, mixed]);
  assert.deepEqual(filterInvoices(invoices, { status: "accepted" }), [reward]);
});
