import assert from "node:assert/strict";
import { test } from "node:test";
import { createIssuanceService } from "../../scripts/invoices/issuance-service.js";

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
  return { service, invoices };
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
  const { service, invoices } = fixture();
  assert.deepEqual(await service.deliverBatch(batchId), { batchId, remaining: 0 });
  assert.deepEqual(await service.deliverBatch(batchId), { batchId, remaining: 0 });
  assert.deepEqual(
    [...invoices.values()].map(({ snapshot }) => snapshot.actorId),
    ["actor", "other"],
  );
});
