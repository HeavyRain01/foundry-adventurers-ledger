import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createdEvent,
  earlierEntries,
  historyEntries,
} from "../../scripts/invoices/history-entries-core.js";

const pairs = ["alex", "morgan"].map((recipientId) => ({ actorId: "shared", recipientId }));
const series = { id: "permits", kind: "series", pairs };
const invoice = (invoiceId, when, pair, occurrence) => ({
  id: invoiceId,
  status: "partial",
  snapshot: { ...pair, series: { id: series.id, occurrence } },
  history: {
    version: 1,
    events: [
      { type: "created", timestamp: when },
      { type: "opened", timestamp: 99 },
    ],
  },
});

test("one GM batch per occurrence across both type filters, including a partial delivery", () => {
  const invoices = [
    invoice("one", 11, pairs[0], "first"),
    invoice("two", 18, pairs[0], "next"),
    invoice("three", 18, pairs[1], "next"),
  ];
  const entries = historyEntries(invoices, {}, [series], true);
  assert.equal(entries.length, 2);
  for (const type of ["mass", "recurring"])
    assert.deepEqual(historyEntries(invoices, { type }, [series], true), entries);
  const current = entries.find((entry) => entry.invoices.length === 2);
  const [previous] = earlierEntries(current, entries);
  assert.deepEqual(previous.unsent, [pairs[1]]);
  assert.equal(previous.invoices[0].id, "one");
  const personal = historyEntries(
    invoices.filter((row) => row.snapshot.recipientId === "alex"),
    {},
    [series],
    false,
  );
  assert.deepEqual(
    personal.map((row) => row.type),
    ["recurring", "recurring"],
  );
  assert.deepEqual(
    earlierEntries(personal[1], personal).map((row) => row.id),
    ["one"],
  );
});

test("bounded History uses creation and excludes unissued schedules and Lifetime retains undated records", () => {
  const records = [series, { ...series, id: "future", dueSeconds: 18 }];
  const invoices = [
    invoice("lower", 12, pairs[0], "a"),
    invoice("upper", 18, pairs[0], "b"),
    invoice("outside", 19, pairs[0], "c"),
    { id: "legacy", snapshot: { ...pairs[0], lines: [] }, status: "paid" },
  ];
  const range = {
    includesInvoice: (row) =>
      createdEvent(row)?.timestamp >= 12 && createdEvent(row)?.timestamp <= 18,
    includesSchedule: (row) => row.dueSeconds === 18,
  };
  const entries = historyEntries(invoices, {}, records, true, range);
  assert.deepEqual(entries.flatMap((row) => row.invoices.map((i) => i.id)).sort(), [
    "lower",
    "upper",
  ]);
  assert.equal(entries.filter((row) => row.type === "scheduled").length, 0);
  assert.equal(historyEntries(invoices, {}, records, true).length, 4);
  assert.equal(historyEntries(invoices, { status: "paid" }, records, true, range).length, 0);
});
