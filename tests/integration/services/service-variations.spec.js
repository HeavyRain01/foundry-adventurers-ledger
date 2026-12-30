import { transactionReview } from "../helpers/review.js";
import { chooseRecipient } from "../helpers/recipients.js";
import {
  addParameter,
  addServiceCurrency,
  dropCatalogDocument,
  saveEntry,
  serviceDescription,
} from "../helpers/catalog.js";
import { historyRecord, seedActor } from "../helpers/invoice.js";
import { captureManagerUI, openManager } from "../helpers/manager.js";
import { fillRewards } from "../helpers/rewards.js";
import { expect, test } from "../helpers/world.js";

async function addVariation(form, name, configure) {
  await form.getByRole("button", { name: "Add variation", exact: true }).click();
  if (name === "Standard") await form.page().locator(".invoices-draft-dialog [value=save]").click();
  const editor = form.locator(".invoices-variation-editor");
  await editor.getByLabel("Name").fill(name);
  await configure?.(editor);
  await editor.getByRole("button", { name: "Save changes" }).click();
  await expect(form.getByRole("button", { name: `Edit ${name}`, exact: true })).toBeVisible();
}

async function addCourierSeal(editor, gm) {
  const seal = await gm.evaluate(async () => {
    const item = await foundry.documents.Item.create({
      name: "Courier seal",
      type: "loot",
      img: "icons/svg/item-bag.svg",
    });
    return item.uuid;
  });
  const price = editor.locator("[data-catalog-prices]");
  await dropCatalogDocument(price.locator("[data-term-drop]"), seal);
  const quantity = price.getByRole("textbox", { name: "Quantity for Courier seal" });
  await quantity.fill("3");
  return { price, quantity };
}

async function verifyVariationLayout(editor, gm, info) {
  const { price, quantity } = await addCourierSeal(editor, gm);
  const column = editor.locator("[data-catalog-prices] .invoices-currency-amount:visible").first();
  const amount = await column.getByRole("textbox").boundingBox();
  const label = await column.locator(".invoices-currency-amount__label").boundingBox();
  expect(label.y + label.height).toBeLessThanOrEqual(amount.y + 1);
  await captureManagerUI(gm, info, "variation-inline-custom");
  await gm.setViewportSize({ width: 650, height: 900 });
  const columns = editor.locator(".invoices-service-columns");
  await expect
    .poll(() =>
      columns.evaluate((column) => getComputedStyle(column).gridTemplateColumns.split(" ").length),
    )
    .toBe(1);
  await editor.getByRole("button", { name: "Save changes" }).scrollIntoViewIfNeeded();
  const footer = gm.getByRole("form", { name: /^(New|Edit) Service$/ }).locator(":scope > footer");
  await expect(footer).toBeHidden();
  await captureManagerUI(gm, info, "variation-inline-narrow");
  await editor.evaluate((element) => {
    element.style.inlineSize = "452px";
  });
  await price.screenshot({ path: info.outputPath("variation-item-452.png") });
  await expect(quantity).toHaveValue("3");
  await price.getByRole("button", { name: "Remove Courier seal" }).click();
  await expect(quantity).toHaveCount(0);
  await editor.evaluate((element) => {
    element.style.removeProperty("inline-size");
  });
  await gm.setViewportSize({ width: 1440, height: 1000 });
}

async function createService(ledger, gm, info) {
  await ledger.getByRole("button", { name: "Services", exact: true }).click();
  await ledger.getByRole("button", { name: "New Service", exact: true }).click();
  const form = ledger.getByRole("form", { name: /^(New|Edit) Service$/ });
  await form.getByLabel("Name", { exact: true }).fill("Courier delivery");
  await serviceDescription(form).fill("Deliver {{parcels}} parcels.");
  await addParameter(form, "parcels", "number");
  await addServiceCurrency(form, "gp", "3");
  await fillRewards(form, [["sp", 2]]);
  await addVariation(form, "Standard");
  await expect(form.getByText("Save the Service before editing variations.")).toBeVisible();
  await addVariation(form, "Express", async (editor) => {
    await editor.getByRole("combobox", { name: "Description", exact: true }).selectOption("custom");
    const description = serviceDescription(editor);
    await expect(description).toHaveText("Deliver {{parcels}} parcels.");
    await description.fill("Deliver {{par");
    await expect(editor.locator('[role=option][data-option="parcels"]')).toBeVisible();
    await description.press("ArrowDown");
    await description.press("Enter");
    await gm.keyboard.insertText(" parcels immediately.");
    await editor.getByRole("combobox", { name: "Price", exact: true }).selectOption("custom");
    await expect(editor.locator('[data-catalog-prices] [data-currency-label="gp"]')).toHaveValue(
      "3",
    );
    await addServiceCurrency(editor, "gp", "@parcels");
    await editor.getByRole("combobox", { name: "Rewards", exact: true }).selectOption("none");
    await verifyVariationLayout(editor, gm, info);
  });
  await saveEntry(form);
}

async function checkQuote(ledger, gm, actorId) {
  const service = ledger.locator("[data-service-card]").filter({ hasText: "Courier delivery" });
  await service.locator("h3 button").click();
  const express = ledger.getByRole("button", { name: "Express", exact: true });
  const variantId = await express.getAttribute("data-catalog-detail");
  await express.click();
  await ledger.getByRole("button", { name: "Start transaction for Express", exact: true }).click();
  const quote = gm.locator('[data-manager-panel="compose"]');
  await chooseRecipient(quote, actorId);
  await quote.getByLabel("parcels", { exact: true }).fill("5");
  await quote.getByRole("button", { name: "Review transaction" }).click();
  await expect(
    transactionReview(quote).locator("[data-charge-ratio]").filter({ hasText: /^5\// }),
  ).toBeVisible();
  await expect(transactionReview(quote).getByText("Deliver 5 parcels immediately.")).toBeVisible();
  await expect(transactionReview(quote).locator(".invoices-reward-indicator")).toHaveCount(0);
  await transactionReview(quote).getByRole("button", { name: "Send to 1 recipient" }).click();
  await expect(quote).toBeHidden();
  await ledger.locator("[data-card-collection]").click();
  return variantId;
}

async function removeSavedVariation(form, gm, name) {
  await form.getByRole("button", { name: `Delete ${name}` }).click();
  const confirmation = gm.getByRole("dialog", { name: "Delete variation?" });
  await confirmation.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(confirmation).toBeHidden();
  await expect(form.getByRole("button", { name: `Edit ${name}`, exact: true })).toHaveCount(0);
}

async function changeVariations(ledger, gm) {
  await ledger.locator("[data-service-edit]").click();
  const form = ledger.getByRole("form", { name: "Edit Service" });
  await removeSavedVariation(form, gm, "Standard");
  await form.getByRole("button", { name: "Edit Express", exact: true }).click();
  await gm.locator(".invoices-draft-dialog [value=save]").click();
  const editor = form.locator(".invoices-variation-editor");
  await editor.getByLabel("Name").fill("Priority");
  await editor.getByRole("combobox", { name: "Price", exact: true }).selectOption("none");
  await editor.getByRole("button", { name: "Save changes" }).click();
  await expect(form.getByRole("button", { name: "Edit Priority" })).toBeVisible();
  return form;
}

async function checkIssuedHistory(ledger, gm) {
  const form = ledger.getByRole("form", { name: "Edit Service" });
  await removeSavedVariation(form, gm, "Priority");
  await saveEntry(form);
  await expect(ledger.getByRole("button", { name: "Priority", exact: true })).toHaveCount(0);
  const issued = await historyRecord(gm);
  await expect(issued.getByText("Express", { exact: true })).toBeVisible();
  await expect(issued.getByText("5 gp", { exact: true }).first()).toBeVisible();
}

test("INV-U07 variations save edits, preserve IDs and resolve terms through quotes", async ({
  world,
}, info) => {
  const { gm } = world;
  const { actorId } = await seedActor(gm);
  let ledger = await openManager(gm);
  await createService(ledger, gm, info);
  const variantId = await checkQuote(ledger, gm, actorId);
  const draft = await changeVariations(ledger, gm);
  await draft.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(ledger.locator("[data-service-card] footer")).toContainText("1 variation");
  await gm.reload();
  await gm.waitForFunction(() => game.ready && game.modules.get("adventurers-ledger")?.api);
  ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "Services", exact: true }).click();
  await expect(ledger.locator("[data-service-card] footer")).toContainText("1 variation");
  await ledger.locator("[data-service-card] h3 button").click();
  await expect(ledger.getByRole("button", { name: "Standard", exact: true })).toHaveCount(0);
  await expect(ledger.getByRole("button", { name: "Priority", exact: true })).toHaveAttribute(
    "data-catalog-detail",
    variantId,
  );
  await ledger.locator("[data-card-collection]").click();
  await ledger.locator("[data-service-edit]").click();
  await expect(ledger.locator("[data-service-variations]")).toContainText("No charge");
  await checkIssuedHistory(ledger, gm);
});
