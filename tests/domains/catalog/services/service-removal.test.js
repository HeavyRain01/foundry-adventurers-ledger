import assert from "node:assert/strict";
import test from "node:test";
import { createFoundryCatalog } from "../../../../scripts/infrastructure/foundry/catalog/foundry-catalog.js";
import { serviceRemoval } from "../../../../scripts/domains/catalog/services/service-removal-core.js";

const entries = [
  { kind: "service", id: "courier", journalId: "campaign" },
  { kind: "service", id: "other" },
  { kind: "variant", id: "express", serviceId: "courier" },
  { kind: "variant", id: "other-variant", serviceId: "other" },
  { kind: "place", id: "gate" },
  { kind: "attachment", id: "at-gate", serviceId: "courier", placeId: "gate" },
  { kind: "placeVariant", id: "override", attachmentId: "at-gate", variantId: "express" },
];
const expectedIds = ["courier", "express", "at-gate", "override"];

test("service deletion includes only the selected service and its owned dependents", () => {
  const records = Object.values(serviceRemoval(entries, "courier")).flat();

  assert.deepEqual(
    records.map((entry) => entry.id),
    expectedIds,
  );
  assert.equal(serviceRemoval(entries, "missing"), null);
  assert.equal(
    serviceRemoval(
      entries.map((entry) =>
        entry.id === "override" ? { ...entry, variantId: "other-variant" } : entry,
      ),
      "courier",
    ),
    null,
  );
});

function journalFixture({ id, ...entry }) {
  return {
    id,
    ownership: { default: 0 },
    getFlag: () => JSON.stringify({ version: entry.variations ? 3 : 2, ...entry }),
    toObject: () => ({ _stats: { lastModifiedBy: "gm" } }),
    canUserModify: (user, action) => user.isGM && action === "delete",
  };
}

function catalogFixture(context) {
  const documents = new Map(entries.map((entry) => [entry.id, journalFixture(entry)]));
  const journal = {
    get contents() {
      return [...documents.values()];
    },
    get: (id) => documents.get(id),
    has: (id) => documents.has(id),
  };
  const user = { isGM: true };
  const options = { veto: null };
  const deleteDocuments = context.mock.fn(async (ids) => {
    for (const id of ids) if (id !== options.veto) documents.delete(id);
  });
  const globals = {
    game: { user, journal, users: new Map([["gm", { isGM: true }]]) },
    foundry: { documents: { JournalEntry: { deleteDocuments } } },
    CONST: { DOCUMENT_OWNERSHIP_LEVELS: { NONE: 0 } },
  };

  for (const [key, value] of Object.entries(globals)) globalThis[key] = value;
  context.after(() => {
    for (const key of Object.keys(globals)) delete globalThis[key];
  });

  const catalog = createFoundryCatalog(() => "Catalog record");

  return { catalog, documents, deleteDocuments, user, options };
}

test("Foundry deletion rechecks GM access, record permission and confirmation freshness", async (context) => {
  const { catalog, deleteDocuments, documents, user, options } = catalogFixture(context);
  const plan = catalog.serviceRemoval("courier");

  user.isGM = false;
  assert.equal(await catalog.deleteService(plan), "Forbidden");
  user.isGM = true;

  const variant = documents.get("express");
  const denied = context.mock.method(variant, "canUserModify", () => false);

  assert.equal(await catalog.deleteService(plan), "Forbidden");
  denied.mock.restore();

  const added = journalFixture({ kind: "variant", id: "late", serviceId: "courier" });

  documents.set(added.id, added);
  assert.equal(await catalog.deleteService(plan), "CatalogDeleteChanged");
  documents.delete(added.id);
  assert.equal(deleteDocuments.mock.callCount(), 0);
  options.veto = "express";
  assert.equal(await catalog.deleteService(plan), "CatalogDeleteFailed");
  assert.equal(documents.has("courier"), true);
  assert.equal(documents.has("override"), false);
  options.veto = null;

  const remaining = catalog.serviceRemoval("courier");

  assert.equal(await catalog.deleteService(remaining), null);
  assert.deepEqual(deleteDocuments.mock.calls.at(-1).arguments, [["courier"]]);
  assert.deepEqual([...documents.keys()], ["other", "other-variant", "gate"]);
});

test("inline variations keep legacy IDs and service deletion includes retired overrides", async (context) => {
  const { catalog, documents, deleteDocuments } = catalogFixture(context);

  function setVariations(variations) {
    documents.set("courier", journalFixture({ ...entries[0], variations }));
  }

  const legacyId = "express";

  setVariations([
    { id: legacyId, name: "Priority" },
    { id: "new-variant", name: "Night" },
  ]);
  assert.equal(catalog.list().find((entry) => entry.id === legacyId).name, "Priority");
  assert.ok(catalog.list().some((entry) => entry.id === "override"));

  const retired = { ...entries.at(-1), id: "retired-override", variantId: "missing-variant" };

  documents.set(retired.id, journalFixture(retired));
  assert.ok(!catalog.list().some((entry) => entry.id === retired.id));

  const plan = catalog.serviceRemoval("courier");

  assert.equal(await catalog.deleteService(plan), null);
  assert.deepEqual(
    deleteDocuments.mock.calls.map(({ arguments: args }) => args[0]),
    [["override", retired.id], [legacyId, "at-gate"], ["courier"]],
  );
  assert.deepEqual([...documents.keys()], ["other", "other-variant", "gate"]);
});
