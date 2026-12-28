import test from "node:test";
import assert from "node:assert/strict";
import { groupCopy } from "../../../../scripts/domains/transactions/quotes/group-copy-core.js";
import { historyEntries } from "../../../../scripts/domains/reporting/history/history-entries-core.js";

const pairs = ["Alex", "Morgan"].map((recipientId) => ({ actorId: "Mira", recipientId }));
const quote = { title: "Original", lines: [{ amount: 4 }] };

test("a recurring group uses the occurrence revision and keeps unsent recipients", () => {
  const series = { id: "weekly", revision: 1, occurrence: "third" };
  const snapshot = { ...pairs[0], ...quote, series };
  const records = [
    {
      kind: "series",
      id: series.id,
      pairs: [pairs[0]],
      quote: { title: "Changed" },
      revisions: [{ number: 1, fields: { name: "Previous", quote, recipients: pairs } }],
    },
  ];
  const [entry] = historyEntries([{ id: "first", snapshot, status: "paid" }], {}, records, true);
  const copy = groupCopy(entry);

  assert.equal(copy.snapshot.title, "Original");
  assert.deepEqual(
    copy.recipients.map((pair) => pair.recipientId),
    ["Alex", "Morgan"],
  );
  assert.equal(copy.snapshot.series, undefined);
});

test("groups without a saved roster deduplicate delivered Actor and user pairs", () => {
  const invoices = [...pairs, pairs[1]].map((pair) => ({ snapshot: { ...quote, ...pair } }));
  const copy = groupCopy({ invoices, type: "mass" });

  assert.equal(copy.recipients.length, 2);
  assert.equal(copy.snapshot.lines[0].amount, 4);
  assert.equal(groupCopy({ invoices, type: "regular" }), undefined);
});

test("an interrupted batch can be copied before its first confirmed delivery", () => {
  const copy = groupCopy({ type: "mass", record: { quote, pairs }, invoices: [] });

  assert.equal(copy.snapshot, quote);
  assert.deepEqual(copy.recipients, pairs);
});
