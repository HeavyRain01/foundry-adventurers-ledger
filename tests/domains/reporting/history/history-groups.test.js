import assert from "node:assert/strict";
import { test } from "node:test";
import { historyOccurrences } from "../../../../scripts/domains/reporting/history/history-groups-core.js";
import { historyEntries } from "../../../../scripts/domains/reporting/history/history-entries-core.js";
import { chargeProgress } from "../../../../scripts/domains/transactions/settlement/contribution-core.js";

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

  const [group] = historyEntries([partial], {}, [record], true);

  assert.deepEqual(group.unsent, [second]);
  assert.deepEqual(
    chargeProgress(group.invoices[0]).map(({ paid, remaining }) => [paid, remaining]),
    [
      [4, 2],
      [1, 1],
    ],
  );

  const retry = invoice("two", { ...second, batch }, "paid");
  const [filtered] = historyEntries([partial, retry], { status: "paid" }, [record], true);

  assert.deepEqual(filtered.invoices, [retry]);
  assert.deepEqual(filtered.unsent, []);
  assert.deepEqual(historyEntries([partial], {}, [record], false)[0].invoices, [partial]);
});

test("schedule history orders occurrences by issue time and groups siblings", () => {
  const series = { id: "one", occurrence: "d1", name: "Dues" };
  const older = invoice("old", { series });
  const sibling = invoice("sibling", { ...second, series });
  const latest = invoice("latest", { series: { ...series, occurrence: "d2" } }, "pending", 3);

  assert.deepEqual(historyOccurrences([older, sibling, latest]), [[latest], [older, sibling]]);
});
