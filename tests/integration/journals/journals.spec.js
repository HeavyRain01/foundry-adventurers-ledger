import {
  addServiceCurrency,
  addNamedEntry,
  openCatalog,
  serviceDescription,
} from "../helpers/catalog.js";
import { historyRecord, issue, saved, seedActor } from "../helpers/invoice.js";
import { invoicePopup } from "../helpers/payment.js";
import { expect, test } from "../helpers/world.js";

function folderTree(gm) {
  return gm.evaluate(() => {
    const folders = game.folders.filter((folder) =>
      folder.getFlag("adventurers-ledger", "journalFolder"),
    );
    return folders.map((folder) => ({
      id: folder.id,
      name: folder.name,
      type: folder.type,
      color: folder.color?.toString(),
      parent: folder.folder?.id ?? null,
    }));
  });
}

async function expectTree(gm) {
  await expect.poll(async () => (await folderTree(gm)).length).toBe(9);
  const folders = await folderTree(gm);
  expect(folders.every((folder) => /^#[a-f0-9]{6}$/i.test(folder.color))).toBe(true);
  expect(new Set(folders.map((folder) => folder.color)).size).toBe(folders.length);
  const root = folders.find((folder) => folder.name === "Adventurer’s Ledger");
  expect(root).toMatchObject({ type: "JournalEntry", parent: null });
  const children = folders.filter((folder) => folder.parent === root.id);
  expect(children.every((folder) => folder.type === "JournalEntry")).toBe(true);
  expect(children.map((folder) => folder.name).sort()).toEqual([
    "Categories",
    "History",
    "Payment Reservations",
    "Places",
    "Recipient Lists",
    "Recurring Series",
    "Services",
    "Transaction Batches",
  ]);
  return folders.sort((first, second) => first.id.localeCompare(second.id));
}

function rewriteLegacySnapshot(gm, invoiceId) {
  return gm.evaluate(async (invoiceId) => {
    const { createVault } = await import(
      "/modules/adventurers-ledger/scripts/infrastructure/persistence/invoice-vault.js"
    );
    const invoice = game.journal.get(invoiceId);
    const vault = createVault();
    const { snapshot, status } = await vault.read(invoice);
    const record = await vault.encode({ snapshot: { ...snapshot, version: 4 }, status });
    const { writeInvoice } = await import(
      "/modules/adventurers-ledger/scripts/infrastructure/persistence/foundry-invoices.js"
    );
    await writeInvoice(invoice, record);
  }, invoiceId);
}

async function prepareLegacyRecords(gm, invoiceId) {
  await rewriteLegacySnapshot(gm, invoiceId);
  return gm.evaluate(async (invoiceId) => {
    const { Folder, JournalEntry } = foundry.documents;
    const unrelated = await Folder.create({ type: "JournalEntry", name: "Invoices" });
    const oldRoot = game.folders.find(
      (folder) => folder.getFlag("adventurers-ledger", "journalFolder") === "root",
    );
    await oldRoot.update({ name: "Invoices" });
    const notes = await JournalEntry.create({ name: "Campaign notes", folder: unrelated.id });
    const service = game.journal.find(
      (journal) => journal.getFlag("adventurers-ledger", "catalogEntry")?.name === "Legacy Dinner",
    );
    const invoice = game.journal.get(invoiceId);
    const records = [service, invoice].map((journal) => ({
      id: journal.id,
      name: journal === service ? "Custom service record" : "Transaction",
      folder: journal.folder.name,
      ownership: journal.toObject().ownership,
      flags: journal.toObject().flags,
    }));
    await JournalEntry.updateDocuments([
      { _id: service.id, folder: null, name: "Custom service record" },
      { _id: invoice.id, folder: null, name: "Invoice" },
    ]);
    return { records, notesId: notes.id, unrelatedId: unrelated.id };
  }, invoiceId);
}

async function confirmMigration(gm, { records, notesId, unrelatedId }) {
  const actual = () =>
    gm.evaluate(
      (recordIds) =>
        recordIds.map((recordId) => {
          const journal = game.journal.get(recordId);
          const { ownership, flags } = journal.toObject();
          return {
            id: journal.id,
            name: journal.name,
            folder: journal.folder?.name,
            ownership,
            flags,
          };
        }),
      records.map((record) => record.id),
    );
  await expect.poll(actual).toEqual(records);
  expect(await gm.evaluate((notesId) => game.journal.get(notesId).folder.id, notesId)).toBe(
    unrelatedId,
  );
  expect(await gm.evaluate((folderId) => game.folders.get(folderId).name, unrelatedId)).toBe(
    "Invoices",
  );
}

async function expectPriorRootRenamed(gm, tree) {
  await gm.evaluate(() => game.folders.get("advLedgrJournal0").update({ name: "Transactions" }));
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  await expect.poll(() => folderTree(gm)).toEqual(expect.arrayContaining(tree));
}

test("INV-J01 the module files Journals under its own root and organizes legacy documents in place", async ({
  world,
}) => {
  const { gm, open } = world;
  const seed = await seedActor(gm);
  const tree = await expectTree(gm);
  await expectPriorRootRenamed(gm, tree);
  await addNamedEntry(await openCatalog(gm), "Service", "Legacy Dinner", async (editor) => {
    await serviceDescription(editor).fill("Dinner");
    await addServiceCurrency(editor, "gp", "5");
  });
  await issue(gm, seed, "Legacy invoice", 5);
  const { id: invoiceId } = await saved(gm, seed.actorId, "Legacy invoice");
  const legacy = await prepareLegacyRecords(gm, invoiceId);
  expect(legacy.records.map((record) => record.folder)).toEqual(["Services", "History"]);
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  await confirmMigration(gm, legacy);
  expect(await expectTree(gm)).toEqual(tree);
  const payer = await open("Payer");
  await payer.locator("[data-invoice-manager]").click();
  await payer.locator('[data-manager-panel="pending"] [data-history-open]').first().click();
  await invoicePopup(payer, "Legacy invoice")
    .getByRole("button", { name: "Pay full balance" })
    .click();
  await expect
    .poll(() => saved(gm, seed.actorId, "Legacy invoice"))
    .toMatchObject({ status: "paid", balance: 15 });
  await expectMigratedHistory(payer);
});

async function expectMigratedHistory(payer) {
  const record = await historyRecord(payer, "Legacy invoice", { realTime: true });
  await expect(record.getByText("5 gp", { exact: true }).first()).toBeVisible();
  await expect(record.getByText("Cora", { exact: true })).toBeVisible();
  await record.getByText("Status history").click();
  await expect(record.locator("ol strong")).toHaveText(["Opened by recipient", "Fulfilled"]);
}
