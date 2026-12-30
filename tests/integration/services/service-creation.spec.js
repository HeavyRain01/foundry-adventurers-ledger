import { checkQuoteEditor } from "../helpers/quote-description.js";
import { seedDeliveryTable, changeNote, checkIssuedDelivery } from "../helpers/delivery-table.js";
import { transactionReview, backToEdit } from "../helpers/review.js";
import { capturePriceColumns, captureRewardColumns } from "./service-currency-columns.js";
import {
  addServiceCurrency,
  addNamedEntry,
  addParameter,
  chooseServiceImage,
  dropCatalogDocument,
  dropFromDirectory,
  openCatalog,
  openCatalogSection,
  openServiceComposer,
  saveEntry,
  seedJournal,
  selectEntry,
  sendService,
  serviceDescription,
} from "../helpers/catalog.js";
import { captureUI, expectAlignedActions } from "../helpers/evidence.js";
import { seedActor } from "../helpers/invoice.js";
import { closeLedger } from "../helpers/manager.js";
import { seedDndItems } from "../helpers/payment.js";
import { expect, test } from "../helpers/world.js";

const NAME = "Guild courier delivery";
const DESCRIPTION = "Deliver {{parcels}} parcels. Note: {{deliveryNote}} / {{deliveryNote}}";
const IMAGE = "icons/environment/settlement/tavern.webp";

async function checkCurrencyReward(form) {
  const rewards = form.locator("[data-rewards]");
  await expect(rewards.locator("[data-reward-add-currency]")).toHaveCount(0);
  const amount = rewards.getByRole("textbox", { name: /silver/i });
  await expect(amount).toHaveValue("");
  await amount.fill("1.5");
  expect(await amount.evaluate((input) => input.validity.customError)).toBe(true);
  await amount.fill("2");
}

async function configureDelivery(form, { journalId, tableId, items }) {
  await form.getByLabel("Name", { exact: true }).fill(NAME);
  await chooseServiceImage(form, IMAGE);
  const journalDrop = form.locator("[data-service-journal-drop]");
  await dropFromDirectory(journalDrop, "journal", journalId);
  await expect(journalDrop.locator("[data-service-journal-open]")).toBeEnabled();
  await journalDrop.getByRole("button", { name: "Remove", exact: true }).click();
  await dropCatalogDocument(journalDrop, `JournalEntry.${journalId}`);
  await writeFormattedDescription(form);
  await selectEntry(form, "Category", "Travel");
  await selectEntry(form, "Category", "Delivery");
  await addParameter(form, "parcels", "number");
  await addParameter(form, "deliveryNote", "rollTable");
  await dropCatalogDocument(
    form.locator("[data-service-table-drop]:visible").last(),
    "RollTable." + tableId,
  );
  await checkCurrencyReward(form);
  await checkEffectReward(form);
  await dropCatalogDocument(form.locator("[data-reward-drop]"), items.writ);
  await expect(
    form.locator("[data-reward-lines]").getByText("Writ", { exact: true }),
  ).toBeVisible();
  await (await addServiceCurrency(form, "sp", "2")).fill("");
  await addServiceCurrency(form, "gp", "@parcels");
  await dropCatalogDocument(form.locator("[data-item-drop]"), items.source);
  const charges = form.locator("[data-catalog-price-lines]");
  await expect(charges.getByText("Guild Voucher", { exact: true })).toBeVisible();
  await charges.getByRole("textbox", { name: "Quantity for Guild Voucher" }).fill("2");
}

async function writeFormattedDescription(form) {
  const description = serviceDescription(form);
  await description.click();
  await description.press("ControlOrMeta+b");
  await form.page().keyboard.insertText(DESCRIPTION);
  await expect(description.locator("strong")).toHaveText(DESCRIPTION);
}

async function checkEffectReward(form) {
  const effectUuid = await form.page().evaluate(async () => {
    const actor = game.actors.find((document) => document.name === "Cora");
    const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [
      { name: "Courier's luck", img: "icons/svg/aura.svg" },
    ]);
    return effect.uuid;
  });
  await dropCatalogDocument(form.locator("[data-reward-drop]"), effectUuid);
  const row = form.locator("[data-reward-lines] > div").filter({ hasText: "Courier's luck" });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Remove Courier's luck", exact: true }).click();
}

async function reopenDelivery(manager, tableId, info) {
  await manager.getByRole("button", { name: /^Guild courier delivery \(/ }).click();
  await manager.getByRole("button", { name: "Edit Guild courier delivery", exact: true }).click();
  const form = manager.locator("[data-catalog-fields]").locator("..");
  await expect(form.locator("[data-service-image-preview]")).toHaveAttribute("src", IMAGE);
  await expect(form.locator("[data-service-journal-open]")).toBeEnabled();
  await expect(form.locator("[data-category-target]")).toHaveText("Delivery");
  await form.getByRole("button", { name: "Remove category Delivery" }).click();
  await expect(form.locator("[data-category-target]")).toHaveText("Drop a category here");
  const slot = form.locator("[data-service-table-drop]:visible").last();
  await expect(slot).toHaveText("Courier delivery notes");
  await expect(slot.getByRole("combobox")).toHaveCount(0);
  await expect(slot.locator("input")).toHaveValue(tableId);
  await slot.screenshot({ path: info.outputPath("saved-service-table.png") });
  await expect(
    form.locator("[data-rewards]").getByRole("textbox", { name: /silver/i }),
  ).toHaveValue("2");
  await expect(form.locator("[data-catalog-price-lines] [data-item-quantity]")).toHaveValue("2");
  await form.getByRole("button", { name: "Cancel", exact: true }).click();
  await manager.getByRole("button", { name: "Discard changes" }).click();
  await expect(form).toBeHidden();
}

async function previewAndIssue(manager, actorId, tableId, info) {
  const gm = manager.page();
  const composer = await openServiceComposer(manager, actorId, /^Guild courier delivery /);
  const saved = composer.locator("[data-description-saved]");
  await expect(composer.locator("[data-table-result]")).toHaveText("Use the gate");
  await composer.getByLabel("parcels", { exact: true }).fill("3");
  await expect(saved.locator("strong")).toHaveText(
    "Deliver 3 parcels. Note: Use the gate / Use the gate",
  );
  await checkQuoteEditor(composer, info);
  await composer.getByRole("button", { name: "Review transaction" }).click();
  const review = transactionReview(composer);
  const firstNote = "Deliver 3 parcels. Note: Use the gate / Use the gate";
  await expect(review.getByText(firstNote)).toBeVisible();
  await changeNote(gm, tableId, "<p>Use the <em>stairs</em></p>");
  await backToEdit(composer);
  await composer.getByRole("button", { name: "Reroll description" }).click();
  const reviewed = "Deliver 3 parcels. Note: Use the stairs / Use the stairs";
  await expect(saved.locator("strong")).toHaveText(reviewed);
  await expect(saved.locator("strong em")).toHaveText(["stairs", "stairs"]);
  await composer.getByRole("button", { name: "Review transaction" }).click();
  await expect(review.locator(".invoices-rich-description strong em")).toHaveText([
    "stairs",
    "stairs",
  ]);
  await captureUI(gm, info, "reviewed-delivery");
  await changeNote(gm, tableId, "<p>Use the alley</p>");
  await sendService(composer);
  await checkIssuedDelivery(gm, reviewed);
}

async function checkNarrowForm(manager, info) {
  const gm = manager.page();
  const desktop = gm.viewportSize();
  const add = manager.getByRole("button", { name: "New Service", exact: true });
  await gm.setViewportSize({ width: 800, height: 820 });
  await add.click();
  const form = manager.getByRole("form", { name: "New Service", exact: true });
  await form.evaluate((element) => element.style.setProperty("inline-size", "488px"));
  const columns = form.locator(".invoices-service-column");
  const details = await columns.first().boundingBox();
  const terms = await columns.last().boundingBox();
  expect(terms.y).toBeGreaterThanOrEqual(details.y + details.height);
  expect(await form.evaluate((element) => element.scrollWidth)).toBeLessThanOrEqual(
    await form.evaluate((element) => element.clientWidth),
  );
  await captureRewardColumns(form, info);
  const create = form.getByRole("button", { name: "Create service", exact: true });
  const cancel = form.getByRole("button", { name: "Cancel", exact: true });
  await create.scrollIntoViewIfNeeded();
  await expect(create).toBeInViewport();
  await expectAlignedActions(cancel, create);
  await captureUI(gm, info, "narrow-service-actions");
  await cancel.click();
  await gm.getByRole("button", { name: "Discard changes" }).click();
  await expect(add).toBeFocused();
  await gm.setViewportSize(desktop);
  await closeLedger(gm);
  await openCatalog(gm);
}

test("INV-C03 New Service saves media, a category, inputs, and mixed terms", async ({
  world,
}, info) => {
  const { gm } = world;
  const { actorId } = await seedActor(gm);
  const items = await seedDndItems(gm, actorId);
  const journalId = await seedJournal(gm);
  const tableId = await seedDeliveryTable(gm);
  const manager = await openCatalog(gm);
  await openCatalogSection(manager, "Categories");
  await addNamedEntry(manager, "Category", "Travel");
  await addNamedEntry(manager, "Category", "Delivery");
  await openCatalogSection(manager, "Services");
  await checkNarrowForm(manager, info);
  await manager.getByRole("button", { name: "New Service", exact: true }).click();
  const form = manager.getByRole("form", { name: "New Service", exact: true });
  await expect(form.getByLabel("Name", { exact: true })).toBeFocused();
  await expect(
    form.locator('select[name="sourceType"], [data-grant-picker], [data-reward-add-source]'),
  ).toHaveCount(0);
  await captureUI(gm, info, "blank-service");
  await configureDelivery(form, { journalId, tableId, items });
  await form.getByRole("heading", { name: "New Service" }).scrollIntoViewIfNeeded();
  await capturePriceColumns(form, info);
  await captureUI(gm, info, "filled-service");
  await saveEntry(form);
  await reopenDelivery(manager, tableId, info);
  await previewAndIssue(manager, actorId, tableId, info);
  await captureUI(gm, info, "final-ui");
});
