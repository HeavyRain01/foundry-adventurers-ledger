import { paneBack } from "../helpers/pane-back.js";
import { transactionReview, expectCharge } from "../helpers/review.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { openCatalog, saveEntry, seedJournal } from "../helpers/catalog.js";
import { readInvoices } from "../helpers/issuance.js";
import { history, seedActor } from "../helpers/invoice.js";
import { captureManagerUI } from "../helpers/manager.js";
import {
  catalogRecord,
  checkCardActions,
  seedEffect,
  seedServices,
  seedVariations,
} from "../helpers/service-list.js";
import { divider } from "../helpers/workspace-sizing.js";
import { expect, test } from "../helpers/world.js";

function servicePanel(manager, second = false) {
  return manager.locator(second ? '[data-pane-key="catalog~2"]' : '[data-pane-key="catalog"]');
}

function serviceCard(pane, entryId) {
  return pane.locator(`[data-service-card="${entryId}"]`);
}

async function checkFilters(manager, ids, info) {
  const pane = servicePanel(manager);
  const primary = serviceCard(pane, ids.serviceId);
  const archived = serviceCard(pane, ids.archivedId);
  await expect(primary).toBeVisible();
  await expect(archived).toBeHidden();
  await pane.getByRole("searchbox").fill("  SeAlEd ");
  await pane.getByRole("combobox", { name: "Category" }).selectOption(ids.categoryId);
  await pane.getByRole("combobox", { name: "Status" }).selectOption("all");
  await expect(primary).toContainText("Courier (");
  await expect(archived).toBeHidden();
  const title = primary.locator("h3 button");
  await title.click();
  await pane.getByRole("button", { name: "Services", exact: true }).click();
  await expect(title).toBeFocused();
  await expect(pane.getByRole("searchbox")).toHaveValue("  SeAlEd ");
  await pane.getByRole("combobox", { name: "Status" }).selectOption("archived");
  await expect(pane.getByRole("heading", { name: "No matching services" })).toBeVisible();
  await captureManagerUI(manager.page(), info, "services-no-matches");
  await pane.getByRole("button", { name: "Clear filters" }).click();
  await expect(pane.getByRole("searchbox")).toBeFocused();
  await expect(pane.getByRole("combobox", { name: "Status" })).toHaveValue("active");
}

async function chooseLayout(manager, name) {
  await manager.getByLabel("Layouts", { exact: true }).click();
  await manager.getByRole("button", { name, exact: true }).click();
}

async function checkPaneIndependence(manager, ids, info) {
  await chooseLayout(manager, "Two columns");
  await manager.getByLabel("Pane 2 destination").locator('[value="catalog"]').click();
  const second = servicePanel(manager, true);
  await second.getByRole("combobox", { name: "Status" }).selectOption("archived");
  await expect(serviceCard(second, ids.archivedId)).toBeVisible();
  await expect(serviceCard(servicePanel(manager), ids.archivedId)).toBeHidden();
  await captureManagerUI(manager.page(), info, "services-two-filters");
  await manager.page().setViewportSize({ width: 1680, height: 1000 });
  await chooseLayout(manager, "Three columns");
  const grip = divider(manager);
  await grip.press("Home");
  await expect(grip).toHaveAttribute("aria-valuenow", "412");
  const card = serviceCard(servicePanel(manager), ids.serviceId);
  await expect(card).toBeVisible();
  const list = card.locator("xpath=ancestor::*[contains(@class, 'invoices-services-list')]");
  expect(await list.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await checkCardActions(card);
  await captureManagerUI(manager.page(), info, "services-minimum-pane");
  await chooseLayout(manager, "Focus");
}

async function checkTiles(manager, ids, info) {
  const gm = manager.page();
  const card = serviceCard(servicePanel(manager), ids.serviceId);
  await expect(card.locator("footer")).toContainText("4 variations");
  await expect(card.getByRole("button", { name: "After hours" })).toHaveCount(0);
  await expect(card.locator(".invoices-category-label")).toContainText("Travel");
  const category = card.getByRole("button", { name: "Travel", exact: true });
  await category.focus();
  await category.press("Enter");
  const detail = manager.locator(".invoices-category-detail");
  await expect(detail.getByRole("heading", { name: "Travel", exact: true })).toBeVisible();
  await (await paneBack(detail)).click();
  await expect(category).toBeFocused();
  await captureManagerUI(gm, info, "services-wide");
  const pane = servicePanel(manager);
  await card.locator("h3 button").click();
  const tiles = pane.locator(".invoices-attached-variations__grid");
  const tile = (name) => tiles.getByRole("button", { name, exact: true });
  await expect(tile("After hours")).toContainText("Overrides Price, Rewards");
  await expect(tile("Express")).toContainText("Inherits all terms");
  await expect(pane.locator(".invoices-catalog-terms-display")).toContainText("1 gp / parcel");
  await expect(pane.locator(".invoices-catalog-terms-display")).toContainText("1 Courier luck");
  await expect(pane.locator(".invoices-catalog-inputs")).toContainText("@parcel");
  await captureManagerUI(gm, info, "service-detail-terms");
  await pane.getByRole("button", { name: "After hours", exact: true }).click();
  await expect(pane.locator(".invoices-catalog-terms-display").getByText("None")).toHaveCount(2);
  await captureManagerUI(gm, info, "variation-explicit-empty");
}

test("INV-U04 Services filters are independent and compact variation cards open resolved terms", async ({
  world,
}, info) => {
  const { gm } = world;
  const { actorId } = await seedActor(gm);
  await seedEffect(gm, actorId);
  const ids = await seedServices(gm, actorId);
  await seedVariations(gm, ids.serviceId);
  const manager = await openCatalog(gm);
  await checkFilters(manager, ids, info);
  await checkPaneIndependence(manager, ids, info);
  await checkTiles(manager, ids, info);
});

async function startCourier(pane, serviceId, actorId) {
  await serviceCard(pane, serviceId).getByRole("button", { name: "Start transaction" }).click();
  const composer = pane.page().locator('[data-manager-panel="compose"]');
  await chooseRecipient(composer, actorId);
  await composer.getByLabel("parcel", { exact: true }).fill("3");
  await composer.getByRole("button", { name: "Review transaction" }).click();
  await expectCharge(composer, 3);
  await transactionReview(composer).getByRole("button", { name: "Send to 1 recipient" }).click();
  await expect(composer).toBeHidden();
}

async function attachService(gm, serviceId, variantId) {
  const placeId = await catalogRecord(gm, { kind: "place", name: "East gate" });
  const attachmentId = await catalogRecord(gm, {
    kind: "attachment",
    name: "Courier at gate",
    serviceId,
    placeId,
  });
  const overrideId = await catalogRecord(gm, {
    kind: "placeVariant",
    name: "Express at gate",
    attachmentId,
    variantId,
  });
  return { placeId, attachmentId, overrideId };
}

async function removeCourier(pane, serviceId, info) {
  const gm = pane.page();
  const card = serviceCard(pane, serviceId);
  const remove = card.getByRole("button", { name: "Delete", exact: true });
  const confirmation = gm.getByRole("dialog", { name: "Delete service?" });
  await remove.click();
  await expect(confirmation).toContainText(
    "4 variations, 1 place attachments, and 1 place-specific overrides",
  );
  await captureManagerUI(gm, info, "services-delete-confirmation");
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(remove).toBeFocused();
  await remove.click();
  const newVariant = await catalogRecord(gm, { kind: "variant", name: "New variation", serviceId });
  await confirmation.getByRole("button", { name: "Delete service" }).click();
  await expect(pane.getByRole("alert")).toContainText("related records changed");
  await expect(remove).toBeFocused();
  await remove.click();
  await confirmation.getByRole("button", { name: "Delete service" }).click();
  await expect(card).toHaveCount(0);
  await expect(pane.getByRole("button", { name: "New Service" })).toBeFocused();
  return newVariant;
}

async function editCourier(pane, serviceId) {
  const edit = serviceCard(pane, serviceId).getByRole("button", { name: "Edit", exact: true });
  await edit.click();
  const form = pane.locator("[data-catalog-fields]").locator("..");
  await form.getByLabel("Name", { exact: true }).fill("Guild courier");
  await saveEntry(form);
  await expect(edit).toBeFocused();
}

test("INV-U05 confirmed service deletion preserves issued history and surviving catalog records", async ({
  world,
}, info) => {
  const { gm } = world;
  const { actorId } = await seedActor(gm);
  await seedEffect(gm, actorId);
  const journalId = await seedJournal(gm);
  const { serviceId, archivedId, categoryId } = await seedServices(gm, actorId, journalId);
  const variants = await seedVariations(gm, serviceId);
  const { placeId, attachmentId, overrideId } = await attachService(gm, serviceId, variants[0]);
  const manager = await openCatalog(gm);
  const pane = servicePanel(manager);
  await startCourier(pane, serviceId, actorId);
  await editCourier(pane, serviceId);
  const newVariant = await removeCourier(pane, serviceId, info);
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  const deleted = [serviceId, ...variants, newVariant, attachmentId, overrideId];
  expect(
    await gm.evaluate((ids) => ids.some((entryId) => game.journal.has(entryId)), deleted),
  ).toBe(false);
  const kept = [archivedId, categoryId, placeId, journalId];
  expect(await gm.evaluate((ids) => ids.every((entryId) => game.journal.has(entryId)), kept)).toBe(
    true,
  );
  expect((await readInvoices(gm))[0].snapshot.catalog.service.name).toBe("Courier");
  await expect(
    (await history(gm)).locator("[data-history-open]").filter({ hasText: "Courier" }),
  ).toBeVisible();
});
