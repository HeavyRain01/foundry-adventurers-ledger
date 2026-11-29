import {
  addNamedEntry,
  editEntry,
  expectCatalogFolders,
  expectPrivateJournal,
  openCatalog,
  openServiceComposer,
  saveEntry,
  seedJournal,
  selectEntry,
  sendService,
} from "./helpers/catalog.js";
import { captureUI } from "./helpers/evidence.js";
import { history, saved, seedActor } from "./helpers/invoice.js";
import { invoicePopup, remainingBalance } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

async function makeDinner(manager, journalId) {
  await addNamedEntry(manager, "Category", "Meals");
  await addNamedEntry(manager, "Place", "The Lion Inn", async (editor) => {
    await editor.getByLabel("Description", { exact: true }).fill("A roadside inn.");
    await editor.getByLabel("Image path").fill("icons/svg/house.svg");
    await editor.getByLabel("Linked Journal").selectOption(journalId);
  });
  await addNamedEntry(manager, "Service", "Dinner", async (editor) => {
    await selectEntry(editor, "Category", /^Meals /);
    await editor.getByLabel("Static description").fill("Inn dinner");
    await editor.getByLabel("gp", { exact: true }).fill("5");
  });
  await addNamedEntry(manager, "Place attachment", "Dinner at the inn", async (editor) => {
    await selectEntry(editor, "Service", /^Dinner /);
    await selectEntry(editor, "Place", /^The Lion Inn /);
    await editor.getByLabel("gp", { exact: true }).fill("6");
  });
  await addNamedEntry(manager, "Variant", "Feast", (editor) =>
    selectEntry(editor, "Service", /^Dinner /),
  );
  await addNamedEntry(manager, "Place-specific variant override", "Inn feast", async (editor) => {
    await selectEntry(editor, "Place attachment", /^Dinner at the inn /);
    await selectEntry(editor, "Variant", /^Feast /);
    await editor.getByLabel("gp", { exact: true }).fill("8");
  });
  await expectCatalogFolders(manager.page());
}

async function dinnerQuote(manager, actorId, variant, info) {
  const composer = await openServiceComposer(manager, actorId, /^Dinner /);
  await selectEntry(composer, "Place", /^The Lion Inn /);
  if (variant) await selectEntry(composer, "Variant", /^Feast /);
  await composer.getByRole("button", { name: "Preview quote" }).click();
  await expect(
    composer.getByText(variant ? "Cora is being charged 8 gp." : "Cora is being charged 6 gp."),
  ).toBeVisible();
  if (variant) await captureUI(manager.page(), info, "place-variant-preview");
  await sendService(composer);
}

async function acceptDinner(payer, variant) {
  const popup = invoicePopup(payer, "Inn dinner");
  await expect(popup.getByText(/Service: Dinner, Place: The Lion Inn/)).toBeVisible();
  if (variant) await expect(popup.getByText(/Variant: Feast/)).toBeVisible();
  await expect(remainingBalance(popup)).toHaveText(variant ? "8 gp" : "6 gp");
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect(popup).toBeHidden();
}

async function archiveDinner(manager) {
  const service = await editEntry(manager, "Service", /^Dinner \(/);
  await service.getByLabel("Name", { exact: true }).fill("Supper");
  await saveEntry(service);
  await (await editEntry(manager, "Service", /^Supper \(/))
    .getByRole("button", { name: "Archive service" })
    .click();
  await expect(manager.getByText("Archived", { exact: true })).toBeVisible();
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
  await archiveDinner(manager);
  await expectPrivateJournal(gm, journalId, payerId);
  await Promise.all([gm.reload(), payer.reload()]);
  await expect((await openCatalog(gm)).getByText("Archived", { exact: true })).toBeVisible();
  const reopened = await history(payer);
  await expect(reopened.getByText(/Service: Dinner, Place: The Lion Inn/)).toHaveCount(2);
  const fulfilled = reopened.locator("[data-invoice-status=paid]");
  await expect(fulfilled.getByText("Charges: 8 gp")).toBeVisible();
  await captureUI(payer, info, "archived-service-history");
  await captureUI(gm, info, "final-ui");
});

async function addParameter(editor, name, type, choices) {
  await editor.getByRole("button", { name: "Add input", exact: true }).click();
  await editor.getByLabel("Input name").last().fill(name);
  await editor.getByLabel("Input type").last().selectOption(type);
  if (choices) await editor.getByLabel("Choices separated by commas").last().fill(choices);
}

async function makeTableService(manager, tableId) {
  await addNamedEntry(manager, "Service", "Trade", async (editor) => {
    await addParameter(editor, "count", "number");
    await addParameter(editor, "dish", "choice", "soup, stew");
    await addParameter(editor, "guest", "text");
    await editor.getByLabel("Description source").selectOption("table");
    await editor.getByRole("combobox", { name: /^RollTable\b/ }).selectOption(tableId);
    await editor.getByLabel("gp", { exact: true }).fill("@count");
  });
  await addNamedEntry(manager, "Service", "Trade", async (editor) => {
    await editor.getByLabel("Static description").fill("Separate listing");
    await editor.getByLabel("gp", { exact: true }).fill("1");
  });
}

async function previewTable(composer) {
  const preview = composer.getByRole("button", { name: "Preview quote" });
  const send = composer.getByRole("button", { name: "Send", exact: true });
  await expect(send).toBeDisabled();
  await composer.getByLabel("count", { exact: true }).fill("0");
  await composer.getByRole("combobox", { name: /^dish\b/ }).selectOption("stew");
  await preview.click();
  await expect(composer.getByLabel("guest", { exact: true })).toBeFocused();
  await composer.getByLabel("guest", { exact: true }).fill("Cora");
  await preview.click();
  await expect(composer.getByRole("alert")).toHaveText(
    "Each quoted amount must be a positive whole number.",
  );
  await composer.getByLabel("count", { exact: true }).fill("3");
  await preview.click();
  await expect(composer.getByText("Cora orders 3 stew", { exact: true })).toBeVisible();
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
  await missing.getByRole("button", { name: "Preview quote" }).click();
  await expect(missing.getByRole("alert")).toContainText("The RollTable is unavailable");
  await expect(missing.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
}

async function expectSavedDescription(gm, payer, actorId) {
  const popup = invoicePopup(payer, "Cora orders 3 stew");
  await expect(remainingBalance(popup)).toHaveText("3 gp");
  await popup.getByRole("button", { name: "Decline" }).click();
  await expect
    .poll(() => saved(gm, actorId, "Cora orders 3 stew"))
    .toMatchObject({ status: "denied", balance: 20 });
  await payer.reload();
  await expect(
    (await history(payer)).getByText("Cora orders 3 stew", { exact: true }),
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
    composer
      .getByRole("combobox", { name: /^Service\b/ })
      .locator("option")
      .filter({ hasText: /^Trade / }),
  ).toHaveCount(2);
  await previewTable(composer);
  await captureUI(gm, info, "generated-quote");
  await sendService(composer);
  await expectSavedDescription(gm, payer, actorId);
  await expectMissingTable(gm, manager, actorId, tableId);
  await captureUI(gm, info, "final-ui");
});
