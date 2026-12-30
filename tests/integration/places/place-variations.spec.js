import { test, expect } from "../helpers/world.js";
import { catalogRecord } from "../helpers/service-list.js";
import { seedActor } from "../helpers/invoice.js";
import { openManager } from "../helpers/manager.js";
import { saveEntry } from "../helpers/catalog.js";
import { matchPaneWidth } from "../helpers/place-detail.js";

async function seed(gm) {
  await seedActor(gm);
  const name = "Guild courier delivery";
  const price = (amount) => [{ tender: '["actor","system.currency.gp",null,null]', amount }];
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    name,
    parameters: [],
    terms: { source: { type: "text", text: "Deliver parcels." }, price: price(1) },
  });
  const variantId = await catalogRecord(gm, {
    kind: "variant",
    serviceId,
    name: "Express delivery",
    terms: { price: price(2) },
  });
  await catalogRecord(gm, { kind: "variant", serviceId, name: "Overnight delivery", terms: {} });
  const economy = await catalogRecord(gm, {
    kind: "variant",
    serviceId,
    name: "Economy delivery",
    terms: {},
  });
  return seedPlace(gm, { serviceId, name, price, variantId, economy });
}
async function seedPlace(gm, { serviceId, name, price, variantId, economy }) {
  const overrides = [
    { id: "expressLocalRate", variantId, name: "Express delivery", terms: { price: price(3) } },
    {
      id: "economyLocalRate",
      variantId: economy,
      name: "Economy delivery",
      terms: { price: price(1) },
      excluded: true,
    },
  ];
  await catalogRecord(gm, {
    version: 4,
    kind: "place",
    name: "Courier Guild Hall",
    description: "The city guild handles sealed deliveries and urgent dispatches.",
    links: [{ attachment: { id: "guildCourierLink", serviceId, name, terms: {} }, overrides }],
  });
}

async function duplicate(form, info) {
  const express = form.locator("[data-place-variant-row]").filter({ hasText: "Express delivery" });
  await express.locator("[data-place-copy]").click();
  const name = form.locator('[name="variationName"]');
  await expect(name).toBeFocused();
  await form.locator("[data-variation-apply]").click();
  await expect(form.locator("[data-place-name-error]")).toBeVisible();
  await name.fill("Royal dispatch");
  await expect(form.locator("[data-variation-custom=price] [data-currency-label=gp]")).toHaveValue(
    "3",
  );
  await form
    .locator(".invoices-variation-editor")
    .screenshot({ path: info.outputPath("copy.png") });
  await form.locator("[data-variation-apply]").click();
  await expect(form.getByRole("button", { name: "Edit Royal dispatch" })).toBeFocused();
  await checkAvailabilityOrder(form, express);
}

async function checkAvailabilityOrder(form, express) {
  await express.locator("[data-place-toggle]").click();
  await expect(express.locator("[data-place-toggle]")).toBeFocused();
  await expect(express.locator("[data-place-toggle]")).toHaveText("Restore");
  await expect(form.locator("[data-place-variant-row] strong")).toHaveText([
    "Overnight delivery",
    "Royal dispatch",
    "Express delivery",
    "Economy delivery",
  ]);
  await express.locator("[data-place-toggle]").press("Enter");
  await expect(express.locator("[data-place-toggle]")).toBeFocused();
  await expect(form.locator("[data-place-variant-row] strong")).toHaveText([
    "Express delivery",
    "Overnight delivery",
    "Royal dispatch",
    "Economy delivery",
  ]);
  await expect(express.locator("[data-place-link-delete]")).toBeVisible();
}

async function addAndDelete(form) {
  await form.locator("[data-add-place-variation]").click();
  await form.locator('[name="variationName"]').fill("Temporary");
  await form.locator("[data-variation-apply]").click();
  await form.getByRole("button", { name: "Edit Temporary" }).click();
  const name = form.locator('[name="variationName"]');
  await name.fill("Revised");
  await form.locator("[data-variation-apply]").click();
  await form.getByRole("button", { name: "Edit Revised" }).click();
  await name.fill("Discarded");
  await form.locator("[data-variation-cancel]").click();
  await form.page().locator(".invoices-draft-dialog [value=discard]").click();
  const remove = form.getByRole("button", { name: "Delete Revised" });
  await remove.click();
  const dialog = form.page().getByRole("dialog", { name: "Delete variation?" });
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(remove).toHaveCount(0);
}

async function checkExcluded(card, info, filename) {
  await expect(card.locator(".invoices-variation-transaction strong").last()).toHaveText(
    "Economy delivery",
  );
  const row = card
    .locator(".invoices-variation-transaction")
    .filter({ hasText: "Economy delivery" });
  await expect(row.getByRole("button", { name: /Economy delivery.*Excluded/ })).toBeDisabled();
  await expect(row).toContainText("Overrides Price");
  await expect(
    row.locator(
      "[data-place-toggle],[data-place-variation],[data-catalog-detail],[data-catalog-start]",
    ),
  ).toHaveCount(0);
  await card.screenshot({
    path: info.outputPath(filename),
    style: "#notifications {visibility:hidden}",
  });
}
async function checkQuote(ledger, info) {
  await ledger.locator("[data-place-card] [data-catalog-detail]").click();
  await ledger.locator("[data-place-disclosure]").click();
  const place = ledger.locator(".invoices-place-detail");
  await checkExcluded(place, info, "detail.png");
  await place.getByRole("button", { name: "Guild courier delivery", exact: true }).click();
  await checkExcluded(ledger.locator(".invoices-service-card-profile"), info, "override.png");
  await ledger.getByRole("button", { name: "Start transaction for Royal dispatch" }).click();
  const pane = ledger.locator("[data-manager-panel=compose]:visible");
  const variation = pane.locator("[data-quote-field=variantId]");
  await expect(variation).toContainText("Royal dispatch");
  await matchPaneWidth(pane, ledger.page(), 326);
  await variation.click();
  const dialog = pane.locator("[data-quote-browser]");
  await expect(dialog.getByText("Economy delivery")).toHaveCount(0);
  await dialog.screenshot({ path: info.outputPath("place-quote.png") });
  await dialog.locator("[data-quote-close]").click();
  await pane.locator("[data-quote-field=attachmentId]").click();
  await dialog.locator('[data-quote-result=""]').click();
  await expect(pane.locator("[data-variant-recovery]:visible")).toContainText("Royal dispatch");
  await expect(pane.locator("[data-catalog-preview]")).toBeDisabled();
  await variation.click();
  await expect(dialog.getByText("Royal dispatch", { exact: true })).toHaveCount(0);
  await expect(dialog.getByText("Economy delivery")).toBeVisible();
  await dialog.screenshot({ path: info.outputPath("recover.png") });
  await dialog.locator('[data-quote-result=""]').click();
  await expect(pane.locator("[data-variant-recovery]:visible")).toHaveCount(0);
}

test("Manage local variations and require a replacement on a direct quote", async ({
  world,
}, info) => {
  test.setTimeout(120000);
  const { gm } = world;
  await seed(gm);
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "Places", exact: true }).click();
  const pane = ledger.locator("[data-manager-panel=places]");
  await pane
    .locator("[data-place-card]")
    .getByRole("button", { name: "Edit", exact: true })
    .click();
  const form = pane.getByRole("form", { name: "Edit Place" });
  await form.locator("[data-place-disclosure]").click();
  await manage(gm, pane, form, info);
  await checkQuote(ledger, info);
});

async function manage(gm, pane, form, info) {
  const warning = gm
    .locator("#notifications .notification")
    .filter({ hasText: /screen resolution|increase your resolution/i });
  await gm.addLocatorHandler(warning.first(), () =>
    warning.evaluateAll((notes) => notes.forEach((note) => note.click())),
  );
  await gm.setViewportSize({ width: 1400, height: 2100 });
  await matchPaneWidth(pane, gm, 960);
  await duplicate(form, info);
  await addAndDelete(form);
  for (const width of [800, 452]) {
    await matchPaneWidth(pane, gm, width);
    await form.screenshot({
      style: "#notifications {visibility:hidden}",
      path: info.outputPath("place-" + width + ".png"),
    });
    expect(await form.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
  await saveEntry(form);
  await matchPaneWidth(pane, gm, 412);
}
