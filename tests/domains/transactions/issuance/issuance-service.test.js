import assert from "node:assert/strict";
import { test } from "node:test";
import { createIssuanceService } from "../../../../scripts/domains/transactions/issuance/issuance-service.js";

const seriesId = "OldSeries0000001";
const batchId = "OldBatch00000001";
const quote = {
  actorId: "actor",
  recipientId: "payer",
  description: "Legacy charge",
  lines: [{ kind: "actor", path: "system.currency.gp", label: "gp", amount: 5 }],
};

function fixture() {
  const records = new Map([
    [seriesId, { id: seriesId, version: 1, name: "Guild dues", days: 7, quote }],
    [batchId, { id: batchId, version: 1, quotes: [quote, { ...quote, actorId: "other" }] }],
  ]);
  const invoices = new Map();
  const repository = {
    isGM: () => true,
    isAuthority: () => true,
    freshDocument: (invoiceId) => invoices.get(invoiceId),
    read: (invoice) => invoice,
    withIssuanceLock: (scope, task) => task(),
    save(snapshot, invoiceId) {
      const invoice = { id: invoiceId, snapshot };

      invoices.set(invoiceId, invoice);

      return invoice;
    },
  };
  const refreshQuote = (snapshot) => ({ snapshot });
  const service = createIssuanceService(
    { get: (role, documentId) => records.get(documentId) },
    repository,
    { refreshQuote },
  );

  return { service, invoices, records };
}

test("version-one series replay their original occurrence and return the original API shape", async () => {
  const { service, invoices } = fixture();
  const issued = await service.issueOccurrence(seriesId, "week:1");

  assert.deepEqual(issued, { invoiceId: issued.invoiceId, created: true });
  assert.deepEqual(await service.issueOccurrence(seriesId, "week:1"), {
    invoiceId: issued.invoiceId,
    created: false,
  });
  assert.equal(invoices.size, 1);
});

test("version-one batch quotes still deliver per recipient and replay safely", async () => {
  const { service, invoices, records } = fixture();
  const record = records.get(batchId);
  const entry = { type: "mass", record, invoices: [], unsent: record.quotes };

  assert.deepEqual(await service.retryMissing(entry), { failures: [] });
  assert.deepEqual(await service.retryMissing(entry), { failures: [] });
  assert.deepEqual(
    [...invoices.values()].map(({ snapshot }) => snapshot.actorId),
    ["actor", "other"],
  );
});

test("History retry restores only missing recipients in the original recurring occurrence", async () => {
  const { service, invoices, records } = fixture();
  const other = { ...quote, actorId: "other" };
  const series = records.get(seriesId);

  series.recipients = [quote, other];
  await service.issueOccurrence(seriesId, "week:1");

  const current = await service.issueOccurrence(seriesId, "week:2", { planned: "Next week" });
  const [first, missing] = current.invoiceIds;
  const untouched = invoices.get(first);

  invoices.delete(missing);

  const entry = { type: "combined", record: series, invoices: [untouched], unsent: [other] };

  assert.deepEqual(await service.retryMissing(entry), { failures: [] });
  assert.equal(invoices.get(missing).snapshot.series.occurrence, "week:2");
  assert.equal(invoices.get(missing).snapshot.series.schedule.planned, "Next week");
  assert.equal(invoices.get(first), untouched);

  const restored = invoices.get(missing);

  await service.retryMissing(entry);
  assert.equal(invoices.get(missing), restored);
  assert.equal(invoices.size, 4);
});
