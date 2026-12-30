import { expect, test } from "../helpers/world.js";

async function oldRecords(gm) {
  const { actorId, recipientId } = await gm.evaluate(() => ({
    actorId: foundry.utils.randomID(),
    recipientId: game.user.id,
  }));
  const service = { version: 2, kind: "service", name: "Ferry", terms: { price: [], old: true } };
  const revisions = {
    record: [{ number: 1, fields: service, author: recipientId, timestamp: 1 }],
  };
  const snapshot = {
    version: 8,
    actorId,
    recipientId,
    title: "Ferry fare",
    lines: [],
    description: "Original terms",
  };
  const invoice = { version: 1, type: "invoice", record: { status: "paid", snapshot } };
  return { service, revisions, invoice };
}

async function seedStrings({ service, revisions, invoice }) {
  const moduleId = "adventurers-ledger";
  const [catalog, receipt] = await foundry.documents.JournalEntry.createDocuments([
    {
      name: "Ferry",
      flags: {
        [moduleId]: {
          catalogEntry: JSON.stringify(service),
          entityVersions: JSON.stringify(revisions),
          unrelated: "keep",
        },
      },
    },
    {
      name: "Custom receipt",
      pages: [{ name: "My notes", type: "text", text: { content: "<p>Existing page</p>" } }],
      flags: { [moduleId]: { invoice: JSON.stringify(invoice) } },
    },
  ]);
  return {
    catalogId: catalog.id,
    receiptId: receipt.id,
    ownership: receipt.toObject().ownership,
    page: receipt.pages.contents[0].id,
    service,
    revisions,
    invoice,
  };
}

function inspect({ catalogId, receiptId }) {
  const catalog = game.journal.get(catalogId);
  const receipt = game.journal.get(receiptId);
  return {
    catalog: catalog.flags["adventurers-ledger"],
    invoice: receipt.flags["adventurers-ledger"].invoice,
    pages: receipt.pages.map((page) => page.id),
    name: receipt.name,
    ownership: receipt.toObject().ownership,
  };
}

async function editRecords({ catalogId, receiptId }) {
  const base = "/modules/adventurers-ledger/scripts/";
  const { writeCatalogRecord } = await import(
    base + "infrastructure/persistence/catalog/foundry-catalog-records.js"
  );
  const { writeInvoice } = await import(base + "infrastructure/persistence/foundry-invoices.js");
  const catalog = game.journal.get(catalogId);
  const receipt = game.journal.get(receiptId);
  const entry = structuredClone(catalog.getFlag("adventurers-ledger", "catalogEntry"));
  const invoice = structuredClone(receipt.getFlag("adventurers-ledger", "invoice"));
  delete entry.terms.old;
  delete invoice.record.snapshot.description;
  await writeCatalogRecord(catalog, entry, null, null, catalog.folder.id);
  await writeInvoice(receipt, invoice);
}

test("string flags migrate in place and later updates replace nested objects", async ({
  world,
}) => {
  const { gm } = world;
  const seed = await gm.evaluate(seedStrings, await oldRecords(gm));
  await gm.reload();
  const dialog = gm.getByRole("dialog").filter({ hasText: "You need to migrate your data" });
  await expect(dialog.locator("li")).toHaveText(["Catalog entries (1)", "Transactions (1)"]);
  await dialog.getByRole("button", { name: "Migrate", exact: true }).click();
  await expect(gm.getByText("Adventurer’s Ledger data migration complete.")).toBeVisible();
  await gm.waitForFunction((id) => game.journal.get(id).folder, seed.catalogId);
  expect(await gm.evaluate(inspect, seed)).toEqual({
    catalog: { catalogEntry: seed.service, entityVersions: seed.revisions, unrelated: "keep" },
    invoice: seed.invoice,
    pages: [seed.page],
    name: "Custom receipt",
    ownership: seed.ownership,
  });
  await gm.evaluate(editRecords, seed);
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  const { catalog, invoice } = await gm.evaluate(inspect, seed);
  expect(catalog.catalogEntry.terms).toEqual({ price: [] });
  expect(catalog.entityVersions.record).toHaveLength(2);
  expect(catalog.unrelated).toBe("keep");
  expect(invoice.record.snapshot).not.toHaveProperty("description");
  await expect(dialog).toHaveCount(0);
});
