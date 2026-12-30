import { transactionReview, expectCharge } from "../helpers/review.js";
import { linkBySearch, verifyOverrideCard } from "../helpers/place-switch.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { addServiceCurrency, saveEntry } from "../helpers/catalog.js";
import { seedActor } from "../helpers/invoice.js";
import { leaveCompose, captureManagerUI, openManager, previewDrop } from "../helpers/manager.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

const placeName = "Courier Guild Hall";
const serviceName = "Guild courier delivery";
const variantName = "Express delivery";

async function seedCatalog(gm) {
  const categoryId = await catalogRecord(gm, { kind: "category", name: "Delivery" });
  const price = (amount) => [{ tender: '["actor","system.currency.gp",null,null]', amount }];
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    name: serviceName,
    categoryId,
    parameters: [],
    terms: {
      source: { type: "text", text: "Send sealed parcels across the city." },
      price: price(5),
    },
  });
  await catalogRecord(gm, {
    kind: "variant",
    name: variantName,
    serviceId,
    terms: { price: price(8) },
  });
  await catalogRecord(gm, {
    kind: "service",
    name: "City messenger",
    parameters: [],
    terms: { source: { type: "text", text: "Deliver a note." }, price: price(2) },
  });
}

async function openPanes(ledger) {
  const layouts = ledger.getByLabel("Layouts", { exact: true });
  await layouts.click();
  await ledger.getByRole("button", { name: "Two columns" }).click();
  await ledger.getByLabel("Pane 1 destination").locator('[value="catalog"]').click();
  await ledger.getByLabel("Pane 2 destination").locator('[value="places"]').click();
  return ledger.locator("[data-manager-panel=places]");
}

async function dragService(ledger, form, info) {
  const handle = ledger
    .locator("[data-service-card]:visible")
    .filter({ hasText: "City messenger" })
    .locator("[data-catalog-drag]");
  const target = form.locator("[data-place-service-drop]");
  const status = form.getByRole("status");
  await previewDrop(ledger.page(), handle, target, info, {
    message: `Link City messenger to ${placeName}`,
    evidence: "place-service-drag-preview",
    status,
    inset: 8,
  });
  await expect(form.getByRole("button", { name: "Edit City messenger" })).toBeVisible();
  await previewDrop(ledger.page(), handle, target, info, {
    message: "City messenger is already linked to this place.",
    evidence: "place-duplicate-link",
    status,
    valid: false,
    inset: 8,
  });
  await expect(status).toHaveText("City messenger is already linked to this place.");
  await expect(form.getByRole("button", { name: "Edit City messenger" })).toHaveCount(1);
}

async function editLocalTerms(form, info) {
  await form.getByRole("button", { name: `Edit ${serviceName}` }).click();
  const editor = form.locator(".invoices-variation-editor");
  const price = editor.getByRole("combobox", { name: "Price", exact: true });
  await price.selectOption("custom");
  await addServiceCurrency(editor, "gp", "6");
  await editor.getByRole("button", { name: "Save changes" }).click();
  await form.getByRole("button", { name: `Edit ${variantName}` }).click();
  await expect(editor.getByText("Inherited from Express delivery · 8 gp")).toBeVisible();
  await price.selectOption("custom");
  await addServiceCurrency(editor, "gp", "10");
  await editor.getByRole("combobox", { name: "Rewards", exact: true }).selectOption("none");
  await captureManagerUI(form.page(), info, "place-variation-override-card");
  await editor.getByRole("button", { name: "Save changes" }).click();
}

async function preview(places, actorId, price) {
  await places.getByRole("button", { name: /^Courier Guild Hall \(/ }).click();
  await places.getByRole("button", { name: serviceName, exact: true }).click();
  await places.getByRole("button", { name: `Start transaction for ${variantName}` }).click();
  if (price === 8) await places.page().locator(".invoices-draft-dialog [value=discard]").click();
  const composer = places.page().locator('[data-manager-panel="compose"]:visible');
  await chooseRecipient(composer, actorId);
  await composer.getByRole("button", { name: "Review transaction" }).click();
  await expectCharge(composer, price);
  await transactionReview(composer).getByRole("button", { name: "Back to edit" }).click();
  await expect(transactionReview(composer)).toBeHidden();
  await leaveCompose(composer.page(), "places");
  await expect(places).toBeVisible();
  const collection = places.getByRole("button", { name: "Places", exact: true });
  if (await collection.isVisible()) await collection.click();
  await expect(places.locator("[data-place-card]")).toBeVisible();
}

async function editPlace(places) {
  const card = places.locator("[data-place-card]").filter({ hasText: placeName });
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  return places.getByRole("form", { name: "Edit Place" });
}

async function restoreServicePrice(places) {
  const form = await editPlace(places);
  await form.getByRole("button", { name: `Edit ${serviceName}` }).click();
  await form.getByRole("button", { name: "Restore inheritance for Price" }).click();
  await form.locator("[data-variation-apply]").click();
  await saveEntry(form);
}

async function restorePrice(places, actorId, info) {
  const form = await editPlace(places);
  await form.page().setViewportSize({ width: 540, height: 840 });
  await form
    .page()
    .locator(".invoices-narrow-panes")
    .getByRole("button", { name: "Places" })
    .click();
  const variation = form.getByRole("button", { name: `Edit ${variantName}` });
  await form.getByRole("button", { name: "Guild courier delivery", exact: true }).click();
  await variation.click();
  const editor = form.locator(".invoices-variation-editor");
  const price = editor.getByRole("combobox", { name: "Price", exact: true });
  await price.selectOption("none");
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await form.page().locator(".invoices-draft-dialog [value=discard]").click();
  await variation.click();
  await expect(price).toHaveValue("custom");
  await editor.getByRole("button", { name: "Restore inheritance for Price" }).click();
  await expect(price).toHaveValue("inherit");
  await captureManagerUI(form.page(), info, "place-narrow-inherited-override");
  await editor.getByRole("button", { name: "Save changes" }).click();
  await saveEntry(form);
  await preview(places, actorId, 8);
}

async function unlinkService(places) {
  const form = await editPlace(places);
  const variation = form.getByRole("button", { name: `Edit ${variantName}` });
  const removeOverride = form.getByRole("button", { name: `Reset override for ${variantName}` });
  await form.getByRole("button", { name: "Guild courier delivery", exact: true }).click();
  await removeOverride.click();
  const reset = form.page().getByRole("dialog", { name: "Reset override?" });
  await reset.getByRole("button", { name: "Reset override" }).click();
  await expect(removeOverride).toBeHidden();
  await expect(variation).toBeVisible();
  await form.getByRole("button", { name: "Cancel", exact: true }).click();
  await form.page().locator(".invoices-draft-dialog [value=discard]").click();
  await editPlace(places);
  await form.getByRole("button", { name: "Guild courier delivery", exact: true }).click();
  await expect(removeOverride).toBeVisible();
  return confirmRemoval(form, variation, places);
}
async function confirmRemoval(form, variation, places) {
  const remove = form.getByRole("button", { name: `Delete ${serviceName}` });
  const confirmation = form.page().getByRole("dialog", { name: "Delete service link?" });
  await remove.click();
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(remove).toBeFocused();
  await remove.click();
  await confirmation.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(variation).toBeHidden();
  await saveEntry(form);
  await editPlace(places);
  await expect(variation).toBeHidden();
  await expect(form.getByRole("button", { name: "Edit City messenger" })).toBeVisible();
  await form.locator("[data-place-service-drop]").click();
  await form.getByRole("searchbox", { name: "Search services" }).fill(serviceName);
  await expect(form.locator("[data-place-link-service]:visible")).toHaveCount(1);
}

test("INV-U09 place forms resolve links before editing local terms", async ({ world }, info) => {
  const { gm } = world;
  test.setTimeout(90_000);
  const { actorId } = await seedActor(gm);
  await seedCatalog(gm);
  const ledger = await openManager(gm);
  const places = await openPanes(ledger);
  const add = places.getByRole("button", { name: "New Place" });
  const form = places.getByRole("form", { name: /^(New|Edit) Place$/ });
  await add.click();
  await expect(form.getByText("No linked services yet.")).toBeVisible();
  await captureManagerUI(gm, info, "place-linked-services-empty");
  await linkBySearch(form);
  await form.getByRole("button", { name: "Cancel", exact: true }).click();
  await form.page().locator(".invoices-draft-dialog [value=discard]").click();
  await add.click();
  await expect(form.getByText("No linked services yet.")).toBeVisible();
  await form.getByLabel("Name", { exact: true }).fill(placeName);
  await linkBySearch(form);
  await dragService(ledger, form, info);
  await verifyOverrideCard(form, info);
  await editLocalTerms(form, info);
  await saveEntry(form);
  await preview(places, actorId, 10);
  await restoreServicePrice(places);
  await restorePrice(places, actorId, info);
  await unlinkService(places);
});
