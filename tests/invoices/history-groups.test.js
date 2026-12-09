import assert from "node:assert/strict";
import { test } from "node:test";
import {
  groupedHistory,
  groupAmounts,
  historyOccurrences,
} from "../../scripts/invoices/history-groups-core.js";

const first = { actorId: "shared", recipientId: "first" };
const second = { actorId: "shared", recipientId: "second" };
const gold = { kind: "actor", path: "system.gp", label: "Gold", amount: 6 };
const seals = {
  kind: "item",
  match: { type: "source", value: "Item.seal" },
  label: "Seal",
  amount: 2,
};

function invoice(invoiceId, fields, status = "pending", timestamp = 1) {
  return {
    id: invoiceId,
    status,
    snapshot: { ...first, lines: [gold, seals], ...fields },
    history: { version: 1, events: [{ type: "created", timestamp }] },
  };
}

test("partial delivery counts each tender once and filtering never turns an issued recipient into an unsent one", () => {
  const record = { kind: "batch", id: "same", name: "Dues", pairs: [first, second] };
  const batch = { id: record.id };
  const partial = invoice("one", { batch, version: 7, rewardRelease: "onFulfillment" }, "partial");
  partial.contributions = [{ amounts: [4, 1] }];
  const [group] = groupedHistory([partial], {}, [record], true);
  assert.deepEqual(group.unsent, [second]);
  assert.deepEqual(groupAmounts(group.invoices), [
    { label: "Gold", issued: 6n, paid: 4n, due: 2n },
    { label: "Seal", issued: 2n, paid: 1n, due: 1n },
  ]);
  const retry = invoice("two", { ...second, batch }, "paid");
  const [filtered] = groupedHistory([partial, retry], { status: "paid" }, [record], true);
  assert.deepEqual(filtered.invoices, [retry]);
  assert.deepEqual(filtered.unsent, []);
  assert.deepEqual(groupedHistory([partial], {}, [record], false)[0].invoice, partial);
});

test("scheduled series use saved identities, update in place, and keep the latest matching activity first", () => {
  const record = {
    kind: "series",
    id: "one",
    name: "Dues",
    pairs: [first, second],
    dueSeconds: 20,
  };
  const other = { ...record, id: "two", dueSeconds: 10 };
  assert.deepEqual(
    groupedHistory([], {}, [record, other], true).map((row) => row.key),
    ["series:two", "series:one"],
  );
  const series = { id: "one", occurrence: "d1", name: "Dues" };
  const older = invoice("old", { series });
  const sibling = invoice("sibling", { ...second, series });
  const latest = invoice("latest", { series: { ...series, occurrence: "d2" } }, "pending", 3);
  const single = invoice("legacy", { series: { name: "Dues" } }, "paid", 2);
  const rows = groupedHistory([older, sibling, single, latest], {}, [record, other], true);
  assert.deepEqual(
    rows.map((row) => row.key ?? row.invoice.id),
    ["series:one", "legacy", "series:two"],
  );
  assert.deepEqual(historyOccurrences(rows[0].invoices), [[latest], [older, sibling]]);
  assert.deepEqual(groupedHistory([], {}, [record], false), []);
  assert.deepEqual(groupedHistory([older], { status: "paid" }, [record], true), []);
});
