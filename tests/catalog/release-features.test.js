import assert from "node:assert/strict";
import test from "node:test";
import { saveVersion, versionFields } from "../../scripts/core/revisions.js";
import { changedTerms, editedTerms } from "../../scripts/catalog/quote-edits-core.js";
import { pendingInvoices } from "../../scripts/domains/transactions/invoices/pending-core.js";
import { createCatalogService } from "../../scripts/catalog/catalog-service.js";

test("older revisions round trip empty, missing and nested fields after reload", () => {
  const values = [
    { name: "One", terms: { rewards: [] } },
    { name: "Two", terms: { rewards: [{ amount: 2 }] }, journalId: "j" },
    { name: "Three", terms: {}, changed: true },
    { name: "Four", terms: { price: [] } },
  ];
  let versions = [];
  for (const fields of values) versions = saveVersion(versions, fields, "gm", 123);
  versions = JSON.parse(JSON.stringify(versions));
  assert.ok(versions.every((row) => row.patch && !row.fields));
  assert.deepEqual(versions[3].patch, [
    [["changed"]],
    [["name"], "Four"],
    [["terms", "price"], []],
  ]);
  values.forEach((value, index) => assert.deepEqual(versionFields(versions, index + 1), value));
  assert.equal(saveVersion(versions, { terms: { price: [] }, name: "Four" }, "gm", 124), versions);
  const restored = saveVersion(versions, versionFields(versions, 1), "gm", 125, 1);
  assert.equal(restored.at(-1).restoredFrom, 1);
  assert.equal(restored.at(-1).number, 5);
  assert.equal(versionFields(versions, 4).name, "Four");
});

test("legacy snapshots and reverse rows migrate without copying unchanged nested fields", () => {
  const terms = { source: { text: "unchanged" }, price: [{ amount: 2 }, { amount: 3 }] };
  const old = [
    { number: 1, reverse: [["name", "A"], ["extra"]] },
    { number: 2, fields: { name: "B", terms, extra: null } },
    { number: 3, fields: { name: "C", terms } },
  ];
  const next = saveVersion(
    old,
    { name: "C", terms: { ...terms, price: [{ amount: 5 }] } },
    "gm",
    123,
  );
  assert.deepEqual(versionFields(next, 1), { name: "A", terms });
  assert.deepEqual(versionFields(next, 2), old[1].fields);
  assert.deepEqual(versionFields(next, 4).terms.price, [{ amount: 5 }]);
  assert.equal(JSON.stringify(next).match(/unchanged/g).length, 1);
  assert.ok(next.every((row) => row.patch && !row.reverse && !row.fields));
});

test("pending counts use invoice and recipient identity even on a shared actor", () => {
  const row = (id, status, recipientId = "player") => ({
    id,
    status,
    snapshot: { recipientId, actorId: "shared" },
  });
  const invoices = [
    row("a", "pending"),
    row("a", "pending"),
    row("b", "partial"),
    row("c", "paid"),
    row("d", "denied"),
    row("e", "pending", "other"),
  ];
  assert.deepEqual(
    pendingInvoices(invoices, "player").map((invoice) => invoice.id),
    ["a", "b"],
  );
});

test("Service edits compare formulas before resolution and preserve explicit removals", async () => {
  const terms = serviceTerms();
  const draft = { selections: [{ tenderId: "gp", amount: "@roll" }], rewardSelections: [] };
  assert.deepEqual(changedTerms(terms, editedTerms(draft)), { price: false, rewards: true });
  const service = {
    id: "s",
    kind: "service",
    name: "Courier",
    terms,
    parameters: [{ name: "roll", type: "inlineRoll", formula: "1d6" }],
  };
  const catalog = createCatalogService(
    { list: () => [service], tenders: () => new Map([["gp", "gold"]]) },
    { preview: async (details) => ({ snapshot: details }) },
  );
  const { details } = await catalog.preview(
    {
      serviceId: "s",
      completeTerms: true,
      selections: [],
      rewardSelections: [{ uuid: "Item.x", amount: "1" }],
    },
    {},
  );
  assert.deepEqual(details.catalog.changedTerms, { price: true, rewards: false });
  assert.deepEqual(details.catalog.rollPlan.charges, []);
  assert.deepEqual(details.selections, []);
  assert.equal(details.rewardSelections.length, 1);
  assert.equal(service.terms.price.length, 1);
});

function serviceTerms() {
  const terms = {
    price: [{ tender: "gp", parameter: "roll" }],
    rewards: [{ uuid: "Item.x", amount: 1 }],
    source: { type: "text", text: "Delivery" },
  };
  return terms;
}
