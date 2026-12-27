import { editServiceCategory } from "./helpers/service-category-target.js";
import { transactionReview } from "./helpers/review.js";
import { checkCategoryGrid, confirmAssignment, openCatalogPanes } from "./helpers/category-grid.js";
import { chooseRecipient } from "./helpers/recipients.js";
import {
  archiveService,
  addServiceCurrency,
  addVariation,
  addNamedEntry,
  chooseServiceImage,
  dropFromDirectory,
  configurePlace,
  revertPlaceVariation,
  saveEntry,
  selectEntry,
  serviceDescription,
} from "./helpers/catalog.js";
import { seedActor } from "./helpers/invoice.js";
import { captureManagerUI, openManager, previewDrop } from "./helpers/manager.js";
import { expect, test } from "./helpers/world.js";

const SERVICE = /^Stable hire \(/;
const ARCHIVED = "Long-distance riding lessons and mountain trail preparation for new travelers";

async function seedServices(manager, journalId) {
  await manager.getByRole("button", { name: "Services", exact: true }).click();
  await addNamedEntry(manager, "Service", "Stable hire", async (editor) => {
    await serviceDescription(editor).fill("A horse for one afternoon");
    await addServiceCurrency(editor, "gp", "4");
    await chooseServiceImage(editor, "icons/environment/settlement/tavern.webp");
    await dropFromDirectory(editor.locator("[data-service-journal-drop]"), "journal", journalId);
    await expect(editor.locator("[data-service-journal-open]")).toHaveText("Stable rates");
  });
  await addVariation(manager, SERVICE, "Overnight", async (editor) => {
    await editor.getByRole("combobox", { name: "Price", exact: true }).selectOption("custom");
    await addServiceCurrency(editor, "gp", "8");
  });
  await addNamedEntry(manager, "Service", ARCHIVED, async (form) => {
    await serviceDescription(form).fill("A day of guided trail instruction");
    await addServiceCurrency(form, "gp", "3");
  });
  await manager.getByRole("button", { name: new RegExp(`^${ARCHIVED}`) }).click();
  await manager.getByRole("button", { name: `Edit ${ARCHIVED}` }).click();
  await archiveService(manager);
  await expect(manager.getByRole("button", { name: "New Service", exact: true })).toBeVisible();
}

async function seedRelations(manager, journalId) {
  await manager.getByRole("button", { name: "Categories", exact: true }).click();
  await addNamedEntry(manager, "Category", "Travel");
  await addNamedEntry(manager, "Category", "Stables");
  await manager.getByRole("button", { name: "Places", exact: true }).click();
  await addNamedEntry(manager, "Place", "East gate", async (editor) => {
    await serviceDescription(editor).fill("Hire horses at the east gate.");
    await chooseServiceImage(editor, "icons/svg/house.svg");
    await dropFromDirectory(editor.locator("[data-service-journal-drop]"), "journal", journalId);
  });
}

async function linkCategory(manager, gm, info) {
  const service = manager.locator("[data-manager-panel=catalog]");
  await service.getByRole("button", { name: SERVICE }).press("Enter");
  await expect(service.getByRole("heading", { name: "Stable hire", exact: true })).toBeFocused();
  const travel = manager.locator("[data-manager-panel=categories] article").filter({
    has: gm.getByRole("button", { name: /^Travel \(/ }),
  });
  await previewDrop(gm, travel.locator("[data-catalog-drag]"), service, info, {
    message: "Assign Travel to Stable hire",
    evidence: "service-category-drop-preview",
  });
  await confirmAssignment(gm);
  const tags = service.locator(".invoices-service-category strong");
  await expect(tags).toHaveText(["Travel"]);
  await service.getByRole("button", { name: "Edit Stable hire" }).click();
  const form = service.getByRole("form", { name: "Edit Service" });
  await editServiceCategory(form, manager, info);
  await saveEntry(form);
  await expect(tags).toHaveText(["Stables"]);
  await captureManagerUI(gm, info, "categorized-service-and-place-panes");
}

async function checkLaunch(pane, gm, actorId, expected) {
  const name = expected.action ?? /^(Start transaction|Start transaction for Stable hire)$/;
  const previous = await pane.locator("[data-manager-content] > :first-child").elementHandle();
  await pane.getByRole("button", { name, exact: true }).click();
  const quote = gm.locator('[data-manager-panel="compose"]:visible');
  await chooseRecipient(quote, actorId);
  if (expected.category) {
    await expect(quote.locator("[name=serviceId] option")).toHaveCount(2);
    await selectEntry(quote, "Service", /^Stable hire /);
  }
  await quote.getByRole("button", { name: "Review transaction" }).click();
  const review = transactionReview(quote);
  await expect(review.locator("[data-charge-ratio]").first()).toHaveText(
    new RegExp("^" + expected.price + "/"),
  );
  for (const text of expected.context ?? [])
    await expect(quote.locator("option:checked").filter({ hasText: text })).toHaveCount(1);
  await review.getByRole("button", { name: "Send to 1 recipient" }).click();
  await expect(review).toBeHidden();
  await expect(pane).toBeVisible();
  await gm.waitForFunction((node) => !node.isConnected, previous);
}

async function checkServiceDetail(manager, gm, actorId, info) {
  const catalog = manager.locator("[data-manager-panel=catalog]");
  await checkLaunch(catalog, gm, actorId, { price: 4 });
  const variationLink = catalog.getByRole("button", { name: "Overnight", exact: true });
  await variationLink.press("Enter");
  await expect(catalog.locator(".invoices-catalog-terms-display")).toContainText("8 gp");
  await checkLaunch(catalog, gm, actorId, {
    action: "Start transaction for Overnight",
    price: 8,
    context: ["Overnight"],
  });
  await catalog.getByRole("button", { name: "Edit Overnight" }).click();
  const form = catalog.getByRole("form", { name: "Edit Service" });
  const editor = form.locator(".invoices-variation-editor");
  await editor.locator('[data-variation-mode="description"]').selectOption("custom");
  await serviceDescription(editor).fill("A horse until the next morning");
  await editor.getByRole("button", { name: "Save changes" }).click();
  await expect(form).toHaveCount(0);
  await expect(catalog.locator("[data-description-preview]")).toHaveText(
    "A horse until the next morning",
  );
  const trail = catalog.getByRole("navigation", { name: "Breadcrumb" });
  await trail.getByRole("button", { name: "Stable hire" }).press("Enter");
  await expect(variationLink).toBeFocused();
  await captureManagerUI(gm, info, "service-detail-and-variation");
  await checkServiceCards(manager, catalog, gm, info);
}

async function checkServiceCards(manager, catalog, gm, info) {
  await manager.getByRole("button", { name: "Swap pane 1 with next pane", exact: true }).click();
  const toolbar = manager.locator("[data-pane-controls]").nth(1);
  expect((await catalog.boundingBox()).x).toBe((await toolbar.boundingBox()).x);
  await expect(catalog.getByRole("heading", { name: "Stable hire", exact: true })).toBeVisible();
  await expect(catalog.getByRole("button", { name: "Stable rates" })).toBeVisible();
  await catalog.getByRole("button", { name: "Services", exact: true }).press("Enter");
  await expect(catalog.getByRole("button", { name: SERVICE })).toBeFocused();
  const active = catalog.locator(".invoices-service-card").filter({ hasText: "Stable hire" });
  await expect(active.getByRole("button", { name: "Stable rates" })).toHaveCount(0);
  await expect(active.locator(".invoices-category-label strong")).toHaveText(["Stables"]);
  await expect
    .poll(() =>
      active.locator(".invoices-entity-grid-header img").evaluate((image) => image.naturalWidth),
    )
    .toBeGreaterThan(0);
  await catalog.getByRole("combobox", { name: "Status" }).selectOption("all");
  const archived = catalog.locator(".invoices-service-card").filter({ hasText: ARCHIVED });
  await expect(archived.getByText("Archived", { exact: true })).toBeVisible();
  await expect(archived.getByRole("button", { name: "Start transaction" })).toHaveCount(0);
  await expect(archived.locator(".invoices-entity-grid-header img")).toHaveCount(0);
  await captureManagerUI(gm, info, "service-cards");
  await gm.setViewportSize({ width: 760, height: 760 });
  const paneSwitch = manager.locator(".invoices-narrow-panes");
  await paneSwitch.getByRole("button", { name: "Services", exact: true }).click();
  await expect(archived).toBeVisible();
  expect(await archived.evaluate((card) => card.scrollWidth <= card.clientWidth)).toBe(true);
  await captureManagerUI(gm, info, "service-cards-narrow");
  await gm.setViewportSize({ width: 1440, height: 1000 });
}

async function checkCategoryLaunch(categories, gm, actorId) {
  await categories.getByRole("button", { name: /^Stables \(/ }).click();
  await checkLaunch(categories, gm, actorId, {
    action: "Start transaction for Stables",
    price: 4,
    category: true,
  });
}

async function checkPlaceAndCategory(manager, gm, actorId, info) {
  const categories = manager.locator("[data-manager-panel=categories]");
  const places = manager.locator("[data-manager-panel=places]");
  await places.getByRole("button", { name: /^East gate \(/ }).click();
  await configurePlace(places);
  await checkLaunch(places, gm, actorId, {
    action: "Start transaction for Overnight",
    price: 10,
    context: ["East gate", "Overnight"],
  });
  await captureManagerUI(gm, info, "place-service-variation-override");
  await revertPlaceVariation(places);
  await checkCategoryLaunch(categories, gm, actorId);
  await places.getByRole("button", { name: "Places", exact: true }).click();
  await checkLaunch(places, gm, actorId, {
    price: 4,
    context: ["East gate"],
  });
}

test("INV-U02 catalog panes link records, edit local overrides and start prefilled transactions", async ({
  world: { gm },
}, info) => {
  test.setTimeout(120_000);
  const { actorId } = await seedActor(gm);
  const journalId = await gm.evaluate(
    async () => (await foundry.documents.JournalEntry.create({ name: "Stable rates" })).id,
  );
  const manager = await openManager(gm);
  await seedServices(manager, journalId);
  await seedRelations(manager, journalId);
  await openCatalogPanes(manager);
  await checkCategoryGrid(manager, gm, info);
  await linkCategory(manager, gm, info);
  await checkPlaceAndCategory(manager, gm, actorId, info);
  await checkServiceDetail(manager, gm, actorId, info);
  await captureManagerUI(gm, info, "final-ui");
});
