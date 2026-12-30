import { test, expect } from "../helpers/world.js";
import { catalogRecord } from "../helpers/service-list.js";
import { openManager } from "../helpers/manager.js";
import { openCatalogSection, selectEntry } from "../helpers/catalog.js";
import { seedActor } from "../helpers/invoice.js";

async function seedQuote(gm) {
  await seedActor(gm);
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    name: "Courier",
    parameters: [],
    terms: { price: [{ tender: '["actor","system.currency.gp",null,null]', amount: 8 }] },
  });
  await catalogRecord(gm, {
    kind: "variant",
    serviceId,
    name: "Express",
    terms: { price: [{ tender: '["actor","system.currency.gp",null,null]', amount: 15 }] },
  });
  for (const [id, name] of [
    ["guildCourierLink", "Guild Hall"],
    ["marketCourierLink", "Market"],
  ])
    await catalogRecord(gm, {
      version: 4,
      kind: "place",
      name,
      links: [{ attachment: { id, serviceId, name: "Courier", terms: {} }, overrides: [] }],
    });
}

async function openQuote(gm) {
  await seedQuote(gm);
  const ledger = await openManager(gm);
  await openCatalogSection(ledger, "Places");
  const places = ledger.locator("[data-manager-panel=places]:visible");
  await places
    .locator("[data-place-card]")
    .filter({ hasText: "Guild Hall" })
    .locator("[data-catalog-detail]")
    .click();
  const start = places.getByRole("button", { name: "Start transaction for Courier", exact: true });
  await start.click();
  const pane = ledger.locator("[data-pane-key=compose]");
  const price = pane.locator("[data-adjustment=price] [data-percent]");
  await expect(price).toHaveValue("0%");
  return { ledger, pane, price, start, dialog: ledger.locator(".invoices-draft-dialog") };
}

test("A single pane protects manual quote edits even with unused Compose instances", async ({
  world: { gm },
}) => {
  const { ledger, pane, price, start, dialog } = await openQuote(gm);
  await price.fill("30");
  await openCatalogSection(ledger, "Places");
  await start.click();
  await expect(dialog).toContainText("Guild Hall");
  await dialog.getByText("Open draft").click();
  await expect(pane).toBeVisible();
  await expect(price).toHaveValue("+30%");
  await openCatalogSection(ledger, "Places");
  await start.click();
  await dialog.getByText("Discard and continue").click();
  await expect(price).toHaveValue("0%");
  await openCatalogSection(ledger, "Places");
  await start.click();
  await expect(pane).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test("Include items alone protects a quote until it is reset", async ({ world: { gm } }, info) => {
  const { pane, dialog } = await openQuote(gm);
  const items = pane.locator("[data-adjustment=rewards] [data-include-items]");
  await items.check();
  await selectEntry(pane, "Variant", /^Express/);
  await expect(dialog).toContainText("Guild Hall");
  await dialog.screenshot({ path: info.outputPath("quote-change.png") });
  await dialog.getByText("Open draft").click();
  await expect(items).toBeChecked();
  await pane.locator("[data-adjustment=rewards] [data-reset-percent]").click();
  await expect(items).not.toBeChecked();
  await selectEntry(pane, "Variant", /^Express/);
  await expect(pane.locator("[data-quote-field=variantId]")).toContainText("Express");
  await expect(dialog).toHaveCount(0);
});

test("Changing Place or variation in a quote protects edited terms", async ({ world: { gm } }) => {
  const { pane, price, dialog } = await openQuote(gm);
  await price.fill("25");
  await selectEntry(pane, "Place", /^Market/);
  await expect(dialog).toContainText("Guild Hall");
  await dialog.getByText("Cancel").click();
  await expect(price).toHaveValue("+25%");
  await expect(pane.locator("[data-quote-field=attachmentId]")).toContainText("Guild Hall");
  await selectEntry(pane, "Place", /^Market/);
  await dialog.getByText("Discard and continue").click();
  await expect(price).toHaveValue("0%");
  const raw = pane.locator("[data-catalog-prices] [data-currency-label=gp]");
  await raw.fill("17");
  await selectEntry(pane, "Variant", /^Express/);
  await expect(dialog).toContainText("Market");
  await dialog.press("Escape");
  await expect(raw).toHaveValue("17");
  await selectEntry(pane, "Variant", /^Express/);
  await dialog.getByText("Discard and continue").click();
  await expect(raw).toHaveValue("15");
  await pane.locator("[data-quote-field=variantId]").click();
  await pane.locator('[data-quote-result=""]').click();
  await expect(raw).toHaveValue("8");
});
