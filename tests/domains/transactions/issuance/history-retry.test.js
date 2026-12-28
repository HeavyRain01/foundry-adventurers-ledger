import assert from "node:assert/strict";
import test from "node:test";
import {
  historyRetry,
  retryMissing,
} from "../../../../scripts/domains/transactions/issuance/history-retry-service.js";

test("History retry checks GM access before reading and rechecks the fresh query before issuance", async () => {
  const issued = [];
  let allowed = false;
  let current = false;
  let reads = 0;
  const entry = { id: "batch", unsent: [{ actorId: "missing" }] };
  const load = () => {
    reads++;

    return {
      current: () => current,
      header: { isGM: allowed },
      entry: (entryId) => (entry.id === entryId ? entry : null),
    };
  };
  const retry = historyRetry({ isGM: () => allowed }, load, (row) => issued.push(row));

  assert.deepEqual(await retry("batch"), { error: "Forbidden" });
  assert.equal(reads, 0);
  allowed = true;
  assert.deepEqual(await retry("batch"), { error: "Forbidden" });
  current = true;
  assert.deepEqual(await retry("other"), { error: "HistoryEntryUnavailable" });
  await retry("batch");
  assert.deepEqual(issued, [entry]);
  assert.equal(reads, 3);
});

test("a missing recipient uses the original batch collection and delivery key", async () => {
  const payer = { actorId: "A", recipientId: "one" };
  const missing = { actorId: "A", recipientId: "two" };
  const record = { id: "batch42", quotes: [payer, missing] };
  const entry = { record, invoices: [{ snapshot: payer }], type: "mass", unsent: [missing] };
  const repository = { isGM: () => true, isAuthority: () => true };
  const reads = [];
  const delivered = [];
  const records = {
    get: (collection, id) => {
      reads.push([collection, id]);

      return record;
    },
  };
  const deliver = (quote, group, occurrence, key) => {
    delivered.push({ quote, group, occurrence, key });

    return {};
  };

  assert.deepEqual(await retryMissing(entry, records, repository, deliver), { failures: [] });
  assert.deepEqual(reads, [["batches", "batch42"]]);
  assert.deepEqual(delivered, [
    { quote: missing, group: record, occurrence: false, key: '["A","two"]' },
  ]);
});
