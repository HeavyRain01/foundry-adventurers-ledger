import { transactionReview } from "./helpers/review.js";
import {
  addServiceCurrency,
  addNamedEntry,
  addParameter,
  addVariation,
  chooseServiceImage,
  dropFromDirectory,
  expectPrivateJournal,
  openCatalog,
  openCatalogSection,
  openServiceComposer,
  renameAndArchiveService,
  saveLegacyTableSource,
  seedJournal,
  selectEntry,
  sendService,
  serviceDescription,
} from "./helpers/catalog.js";
import { addDinnerOverrides, expectCatalogFolders } from "./helpers/dinner-catalog.js";
import { captureUI } from "./helpers/evidence.js";
import { history, historyRecord, saved, seedActor } from "./helpers/invoice.js";
import { invoicePopup, remainingBalance } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

async function makeDinner(manager, journalId) {
  await openCatalogSection(manager, "Categories");
  await addNamedEntry(manager, "Category", "Meals");
  await openCatalogSection(manager, "Places");
  await addNamedEntry(manager, "Place", "The Lion Inn", async (editor) => {
    await serviceDescription(editor).fill("A roadside inn.");
    await chooseServiceImage(editor, "icons/svg/house.svg");
    await dropFromDirectory(editor.locator("[data-service-journal-drop]"), "journal", journalId);
  });
  await openCatalogSection(manager, "Services");
  await addNamedEntry(manager, "Service", "Dinner", async (editor) => {
    await selectEntry(editor, "Category", "Meals");
    await serviceDescription(editor).fill("Inn dinner");
    await addServiceCurrency(editor, "gp", "5");
  });
  await addVariation(manager, /^Dinner \(/, "Feast");
  await addDinnerOverrides(manager);
  await expectCatalogFolders(manager.page());
}

async function dinnerQuote(manager, actorId, variant, info) {
  const composer = await openServiceComposer(manager, actorId, /^Dinner /);
  await selectEntry(composer, "Place", /^The Lion Inn /);
  if (variant) await selectEntry(composer, "Variant", /^Feast /);
  await composer.getByRole("button", { name: "Review transaction" }).click();
  await expect(
    transactionReview(composer)
      .locator("[data-charge-ratio]")
      .filter({ hasText: variant ? /^8\// : /^6\// }),
  ).toBeVisible();
  if (variant) await captureUI(manager.page(), info, "place-variant-preview");
  await sendService(composer);
}

async function acceptDinner(payer, variant) {
  const popup = invoicePopup(payer, "Inn dinner");
  await expect(popup.getByText("The Lion Inn", { exact: true })).toBeVisible();
  if (variant) await expect(popup.getByText("Feast", { exact: true })).toBeVisible();
  await expect(remainingBalance(popup)).toContainText([variant ? /8\/.*gp/ : /6\/.*gp/]);
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect(popup).toBeHidden();
}

test("INV-C01 places and variants preserve historical quotes through catalog edits and archival", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const { actorId, payerId } = await seedActor(gm);
  const journalId = await seedJournal(gm);
  const manager = await openCatalog(gm);
  await makeDinner(manager, journalId);
  for (const variant of [false, true]) {
    await dinnerQuote(manager, actorId, variant, info);
    await acceptDinner(payer, variant);
    await expect
      .poll(() => saved(gm, actorId, "Inn dinner"))
      .toMatchObject({ balance: variant ? 6 : 14 });
  }
  await openCatalogSection(manager, "Services");
  await renameAndArchiveService(manager, /^Dinner \(/, "Supper");
  await expectPrivateJournal(gm, journalId, payerId);
  await Promise.all([gm.reload(), payer.reload()]);
  const catalog = await openCatalog(gm);
  await catalog.getByRole("combobox", { name: "Status" }).selectOption("archived");
  await expect(catalog.locator("[data-service-card] > small")).toHaveText("Archived");
  await verifyArchivedHistory(payer, info);
});

async function verifyArchivedHistory(payer, info) {
  const reopened = await history(payer);
  await expect(
    reopened.locator("article").filter({ hasText: "Dinner" }).filter({ hasText: "The Lion Inn" }),
  ).toHaveCount(2);
  const fulfilled = reopened.locator("[data-invoice-status=paid]");
  await expect(fulfilled.getByText("8 gp")).toBeVisible();
  await captureUI(payer, info, "archived-service-history");
}

async function makeTableService(manager, tableId) {
  await addNamedEntry(manager, "Service", "Trade", async (editor) => {
    await addParameter(editor, "count", "number");
    await addParameter(editor, "dish", "choice", "soup, stew");
    await addParameter(editor, "guest", "text");
    await serviceDescription(editor).fill("Legacy menu");
    await addServiceCurrency(editor, "gp", "@count");
  });
  await saveLegacyTableSource(manager.page(), "Trade", tableId);
  await addNamedEntry(manager, "Service", "Trade", async (editor) => {
    await serviceDescription(editor).fill("Separate listing");
    await addServiceCurrency(editor, "gp", "1");
  });
}

async function previewTable(composer) {
  const preview = composer.getByRole("button", { name: "Review transaction" });
  const review = transactionReview(composer);
  const send = review.getByRole("button", { name: "Send to 1 recipient" });
  await expect(review).toBeHidden();
  await composer.getByLabel("count", { exact: true }).fill("0");
  await composer.getByRole("combobox", { name: /^dish\b/ }).selectOption("stew");
  await preview.click();
  await expect(composer.getByLabel("count", { exact: true })).toBeFocused();
  await expect(composer.getByLabel("guest", { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await expect(composer.getByRole("alert")).toContainText("guest");
  await composer.getByLabel("guest", { exact: true }).fill("Cora");
  await preview.click();
  await expect(composer.getByRole("alert")).toContainText("count: enter a positive whole number.");
  await expect(composer.getByRole("alert")).not.toContainText("guest");
  await composer.getByLabel("count", { exact: true }).fill("3");
  await preview.click();
  await expect(review.getByText("Cora orders 3 stew", { exact: true })).toBeVisible();
  await review.getByRole("button", { name: "Back to edit" }).click();
  await composer.getByRole("button", { name: "Reroll description" }).click();
  await expect(send).toBeEnabled();
}

async function seedTable(gm) {
  return gm.evaluate(
    async () =>
      (
        await foundry.documents.RollTable.create({
          name: "Deterministic menu",
          formula: "1d1",
          results: [
            {
              type: "text",
              description: "<p>{{guest}} orders {{count}} {{dish}}</p>",
              range: [1, 1],
            },
          ],
        })
      ).id,
  );
}

async function expectMissingTable(gm, manager, actorId, tableId) {
  await gm.evaluate((tableId) => game.tables.get(tableId).delete(), tableId);
  const missing = await openServiceComposer(manager, actorId, /^Trade /);
  await missing.getByLabel("count", { exact: true }).fill("1");
  await missing.getByRole("combobox", { name: /^dish\b/ }).selectOption("soup");
  await missing.getByLabel("guest", { exact: true }).fill("Cora");
  await missing.getByRole("button", { name: "Review transaction" }).click();
  await expect(missing.getByRole("alert")).toContainText("The RollTable is unavailable");
  await expect(transactionReview(missing)).toBeHidden();
}

async function expectSavedDescription(gm, payer, actorId) {
  const popup = invoicePopup(payer, "Cora orders 3 stew");
  await expect(remainingBalance(popup)).toContainText([/3\/.*gp/]);
  await popup.getByLabel("Comment (optional unless declining)").fill("Returning tomorrow.");
  await popup.getByRole("button", { name: "Decline" }).click();
  await expect
    .poll(() => saved(gm, actorId, "Cora orders 3 stew"))
    .toMatchObject({ status: "denied", balance: 20 });
  await payer.reload();
  await expect(
    (await historyRecord(payer)).getByText("Cora orders 3 stew", { exact: true }),
  ).toBeVisible();
}

test("INV-C02 typed inputs and a RollTable resolve before send and survive reload", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const { actorId } = await seedActor(gm);
  const tableId = await seedTable(gm);
  const manager = await openCatalog(gm);
  await makeTableService(manager, tableId);
  const composer = await openServiceComposer(manager, actorId, /^Trade /);
  await expect(
    composer.locator('select[name="serviceId"] option').filter({ hasText: /^Trade / }),
  ).toHaveCount(2);
  await previewTable(composer);
  await captureUI(gm, info, "generated-quote");
  await sendService(composer);
  await expectSavedDescription(gm, payer, actorId);
  await expectMissingTable(gm, manager, actorId, tableId);
  await captureUI(gm, info, "final-ui");
});
