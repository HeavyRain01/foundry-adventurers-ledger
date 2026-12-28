import { test } from "node:test";
import assert from "node:assert/strict";
import {
  arrivalGroups,
  unseenArrival,
  receiptTokens,
} from "../../../scripts/domains/notifications/arrival-core.js";

const issued = {
  id: "one",
  status: "pending",
  snapshot: { recipientId: "player", batch: { id: "batch" } },
};

test("delivery defaults to notify and shared invoices address each user once", () => {
  assert.equal(arrivalGroups(issued)[0].open, false);

  const shared = {
    ...issued,
    snapshot: { playerAlert: "open" },
    shares: [{ recipientId: "a" }, { recipientId: "b" }, { recipientId: "a" }],
  };
  const notices = arrivalGroups(shared);

  assert.deepEqual(
    notices.map((row) => row.recipient),
    ["a", "b"],
  );
  assert.ok(notices.every((row) => row.open));
  for (const status of ["scheduled", "paused", "paid", "denied", "processing", "partial"]) {
    assert.deepEqual(arrivalGroups({ ...issued, status }), []);
  }
});

test("scheduled occurrences and other players have independent alert groups", () => {
  const key = (occurrence, recipientId) =>
    arrivalGroups({ ...issued, snapshot: { recipientId, series: { id: "same", occurrence } } })[0]
      .key;

  assert.notEqual(key("Monday", "a"), key("Tuesday", "a"));
  assert.notEqual(key("Monday", "a"), key("Monday", "b"));
});

test("login respects recipient, pending status and prior receipts without replaying legacy saves", () => {
  const record = { ...issued, arrivalToken: "unique" };
  const empty = new Set();

  assert.equal(unseenArrival(record, "player", empty).invoiceId, "one");
  assert.equal(unseenArrival(record, "player", new Set(["unique"])), undefined);
  assert.equal(unseenArrival(record, "someone", empty), undefined);
  assert.equal(unseenArrival(issued, "player", empty), undefined);
  for (const status of ["paid", "denied", "partial", "cancelled", "scheduled"])
    assert.equal(unseenArrival({ ...record, status }, "player", empty), undefined);
});

test("Only addressed players get new alerts for shared reminders, even after login", () => {
  const snapshot = { playerAlert: "open" };
  const shares = [{ recipientId: "player" }, { recipientId: "other" }];
  const note = { targets: [shares[0]], alertToken: "first" };
  const invoice = { ...issued, shares, snapshot, arrivalToken: "issue", notices: [note] };
  const seen = new Set(["issue"]);
  const row = unseenArrival(invoice, "player", seen);

  assert.equal(row.reminderToken, "first");
  assert.equal(row.open, true);
  assert.equal(unseenArrival(invoice, "other", seen), undefined);
  assert.deepEqual(receiptTokens(invoice, "player"), ["issue", "first"]);
  seen.add("first");
  assert.equal(unseenArrival({ ...invoice, revision: 99 }, "player", seen), undefined);
  invoice.notices.push({ ...note, alertToken: "second" });
  assert.equal(unseenArrival(invoice, "player", seen).reminderToken, "second");
  assert.equal(unseenArrival({ ...invoice, status: "paid" }, "player", seen), undefined);
});
