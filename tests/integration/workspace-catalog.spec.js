import { addNamedEntry, saveEntry, selectEntry } from "./helpers/catalog.js";
import { seedActor } from "./helpers/invoice.js";
import { captureManagerUI, openManager } from "./helpers/manager.js";
import { expect, test } from "./helpers/world.js";

const SERVICE = /^Stable hire \(/;
const ARCHIVED = "Long-distance riding lessons and mountain trail preparation for new travelers";

async function seedServices(manager, gm, journalId) {
  await manager.getByRole("button", { name: "Catalog", exact: true }).click();
  await addNamedEntry(manager, "Service", "Stable hire", async (editor) => {
    await editor.getByLabel("Static description").fill("A horse for one afternoon");
    await editor.getByLabel("gp", { exact: true }).fill("4");
    await editor.getByLabel("Image path").fill("icons/environment/settlement/tavern.webp");
    await editor.getByLabel("Linked Journal").selectOption(journalId);
  });
  await manager.getByRole("button", { name: SERVICE }).click();
  await manager.getByRole("button", { name: "Add variation" }).click();
  const editor = gm.getByRole("dialog", { name: "New Variant" });
  await expect(editor.getByRole("combobox", { name: "Service", exact: true })).toBeDisabled();
  await editor.getByLabel("Name", { exact: true }).fill("Overnight");
  await editor.getByLabel("Image path").fill("icons/environment/settlement/tent.webp");
  await editor.getByLabel("gp", { exact: true }).fill("8");
  await saveEntry(editor);
  await manager.getByRole("button", { name: "Services", exact: true }).click();
  await addNamedEntry(manager, "Service", ARCHIVED, async (form) => {
    await form.getByLabel("Static description").fill("A day of guided trail instruction");
    await form.getByLabel("gp", { exact: true }).fill("3");
  });
  await manager.getByRole("button", { name: new RegExp(`^${ARCHIVED}`) }).click();
  await manager.getByRole("button", { name: "Edit details" }).click();
  await manager.getByRole("button", { name: "Archive service" }).click();
  await expect(manager.getByText("Archived", { exact: true })).toBeVisible();
  await manager.getByRole("button", { name: "Services", exact: true }).click();
}

async function seedRelations(manager) {
  await manager.getByRole("button", { name: "Categories", exact: true }).click();
  await addNamedEntry(manager, "Category", "Travel");
  await addNamedEntry(manager, "Category", "Lodging");
  await manager.getByRole("button", { name: "Places", exact: true }).click();
  await addNamedEntry(manager, "Place", "East gate");
}

async function openCatalogPanes(manager) {
  await manager.getByText("Layouts", { exact: true }).click();
  await manager.getByRole("button", { name: "Three columns" }).click();
  await manager.getByText("Layouts", { exact: true }).click();
  await manager.getByLabel("Pane 1 destination").selectOption("catalog");
  await manager.getByLabel("Pane 2 destination").selectOption("categories");
  await manager.getByLabel("Pane 3 destination").selectOption("places");
}

async function linkCategory(manager, gm, info) {
  const service = manager.locator("[data-manager-panel=catalog]");
  await service.getByRole("button", { name: SERVICE }).press("Enter");
  await expect(service.getByRole("heading", { name: "Stable hire", exact: true })).toBeFocused();
  const travel = manager.locator("[data-manager-panel=categories] article").filter({
    has: gm.getByRole("button", { name: /^Travel \(/ }),
  });
  await previewCategoryDrop(gm, travel.locator("[data-catalog-drag]"), service, info);
  const tags = service.locator(".invoices-catalog-tags li");
  await expect(tags).toHaveText(["Travel"]);
  await service
    .getByRole("combobox", { name: "Attach category" })
    .selectOption({ label: "Lodging" });
  await service.getByRole("button", { name: "Attach category" }).press("Enter");
  await expect(tags).toHaveText(["Travel", "Lodging"]);
  await captureManagerUI(gm, info, "categorized-service-and-place-panes");
}

async function previewCategoryDrop(gm, handle, target, info) {
  await handle.scrollIntoViewIfNeeded();
  const source = await handle.boundingBox();
  const paneBox = await target.boundingBox();
  await gm.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await gm.mouse.down();
  try {
    await gm.mouse.move(paneBox.x + 20, paneBox.y + 20, { steps: 8 });
    await gm.mouse.move(paneBox.x + 22, paneBox.y + 22);
    await expect(target.getByRole("status")).toHaveText("Attach Travel to Stable hire");
    await expect(target).toHaveClass(/invoices-valid-drop/);
    await captureManagerUI(gm, info, "service-category-drop-preview");
  } finally {
    await gm.mouse.up();
  }
}

async function configurePlace(manager) {
  const places = manager.locator("[data-manager-panel=places]");
  await places.getByRole("button", { name: /^East gate \(/ }).click();
  await places
    .getByRole("combobox", { name: "Link service" })
    .selectOption({ label: "Stable hire" });
  await places.getByRole("button", { name: "Link service" }).press("Enter");
  await places.getByRole("button", { name: "Stable hire", exact: true }).click();
  await places.getByRole("button", { name: "Edit details" }).click();
  await places.getByLabel("gp", { exact: true }).fill("6");
  await places.getByRole("button", { name: "Save", exact: true }).click();
  await expect(places.getByText("Local overrides · 6 gp")).toBeVisible();
  await places.getByRole("button", { name: "Inherited charges · Revert to inherited" }).click();
  await expect(places.getByText("Local overrides · 6 gp")).toBeHidden();
  await expect(places.getByText("4 gp", { exact: true })).toBeVisible();
}

async function checkLaunch(pane, gm, actorId, expected) {
  await pane
    .getByRole("button", { name: expected.action ?? "Start transaction", exact: true })
    .click();
  const quote = gm.getByRole("dialog", { name: "New transaction" });
  await quote.getByLabel("Actor", { exact: true }).selectOption(actorId);
  if (expected.category) {
    await expect(quote.getByLabel("Service").locator("option")).toHaveCount(2);
    await selectEntry(quote, "Service", /^Stable hire /);
  }
  await quote.getByRole("button", { name: "Preview quote" }).click();
  await expect(quote.getByText(expected.price)).toBeVisible();
  if (expected.context) await expect(quote.getByText(expected.context)).toBeVisible();
  await quote.getByRole("button", { name: "Close Window" }).click();
}

async function checkServiceDetail(manager, gm, actorId, info) {
  const catalog = manager.locator("[data-manager-panel=catalog]");
  await checkLaunch(catalog, gm, actorId, { price: "Cora is being charged 4 gp." });
  const variation = catalog.locator(".invoices-variation-card");
  await expect(variation.getByText("Charges: 8 gp")).toBeVisible();
  await checkLaunch(variation, gm, actorId, {
    action: "Start transaction for Overnight",
    price: "Cora is being charged 8 gp.",
    context: /Variant: Overnight/,
  });
  await variation.getByRole("button", { name: "Edit Overnight" }).click();
  const editor = gm.getByRole("dialog", { name: "Edit Variant" });
  const source = editor.locator('[name="sourceType"]');
  await source.selectOption("text");
  await editor.getByLabel("Static description").fill("A horse until the next morning");
  await saveEntry(editor);
  const variationLink = variation.getByRole("button", { name: "Overnight", exact: true });
  await expect(variationLink).toBeFocused();
  await variationLink.press("Enter");
  await expect(catalog.getByText("A horse until the next morning", { exact: true })).toBeVisible();
  const trail = catalog.getByRole("navigation", { name: "Service location" });
  await trail.getByRole("button", { name: "Stable hire" }).press("Enter");
  await expect(variationLink).toBeFocused();
  await captureManagerUI(gm, info, "service-detail-and-variation");
  await checkServiceCards(manager, catalog, gm, info);
}

async function checkServiceCards(manager, catalog, gm, info) {
  await manager.getByLabel("Pane 2 destination").selectOption("catalog");
  await expect(catalog).toHaveCSS("grid-column-start", "2");
  await expect(catalog.getByRole("heading", { name: "Stable hire", exact: true })).toBeVisible();
  await catalog.getByRole("button", { name: "Services", exact: true }).press("Enter");
  await expect(catalog.getByRole("button", { name: SERVICE })).toBeFocused();
  const active = catalog.locator(".invoices-service-card").filter({ hasText: "Stable hire" });
  await expect(active.getByRole("button", { name: "Stable rates" })).toBeVisible();
  await expect(active.locator(".invoices-catalog-tags li")).toHaveText(["Travel", "Lodging"]);
  await expect
    .poll(() => active.locator("img").evaluate((image) => image.naturalWidth))
    .toBeGreaterThan(0);
  const archived = catalog.locator(".invoices-service-card").filter({ hasText: ARCHIVED });
  await expect(archived.getByText("Archived", { exact: true })).toBeVisible();
  await expect(archived.getByRole("button", { name: "Start transaction" })).toHaveCount(0);
  await expect(archived.locator("img")).toHaveCount(0);
  await captureManagerUI(gm, info, "service-cards");
  await gm.setViewportSize({ width: 760, height: 760 });
  await manager.locator(".invoices-narrow-panes").getByRole("button", { name: "Catalog" }).click();
  await expect(archived).toBeVisible();
  expect(await archived.evaluate((card) => card.scrollWidth <= card.clientWidth)).toBe(true);
  await captureManagerUI(gm, info, "service-cards-narrow");
  await gm.setViewportSize({ width: 1440, height: 1000 });
}

test("INV-U02 catalog panes link records, edit local overrides and start prefilled transactions", async ({
  world,
}, info) => {
  const { gm } = world;
  test.setTimeout(90_000);
  const { actorId } = await seedActor(gm);
  const journalId = await gm.evaluate(
    async () => (await foundry.documents.JournalEntry.create({ name: "Stable rates" })).id,
  );
  const manager = await openManager(gm);
  await seedServices(manager, gm, journalId);
  await seedRelations(manager);
  await openCatalogPanes(manager);
  await linkCategory(manager, gm, info);
  await configurePlace(manager);
  const categories = manager.locator("[data-manager-panel=categories]");
  const places = manager.locator("[data-manager-panel=places]");
  await checkLaunch(categories.locator("article").filter({ hasText: "Travel" }), gm, actorId, {
    price: "Cora is being charged 4 gp.",
    category: true,
  });
  await places.getByRole("button", { name: "Back to cards" }).click();
  await checkLaunch(places, gm, actorId, {
    price: "Cora is being charged 4 gp.",
    context: /Place: East gate/,
  });
  await checkServiceDetail(manager, gm, actorId, info);
  await expect(manager.getByLabel("Pane 1 destination")).toBeVisible();
  await captureManagerUI(gm, info, "final-ui");
});
