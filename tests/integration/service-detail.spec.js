import {
  capture,
  checkActiveOverrides,
  checkEditorLayout,
} from "./helpers/variation-editor-layout.js";
import { replaceOverrideTable } from "./helpers/override-table.js";
import { seedDeliveryTable } from "./helpers/delivery-table.js";
import { checkDetailCard } from "./helpers/detail-card.js";
import { openCatalog } from "./helpers/catalog.js";
import { catalogRecord } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

async function sources(gm) {
  return gm.evaluate(async () => {
    const receipt = await foundry.documents.Item.create({
      name: "Sealed receipt",
      type: "loot",
      img: "icons/svg/book.svg",
    });
    const pack = game.packs.find((row) => row.documentName === "Item" && row.visible);
    const index = await pack.getIndex();
    const item = await pack.getDocument(index.contents[0]._id);
    return { world: receipt.uuid, pack: item.uuid, itemName: item.name };
  });
}

async function seed(gm, items) {
  const image = "icons/environment/settlement/tavern.webp";
  const categoryId = await catalogRecord(gm, {
    kind: "category",
    name: "Transport",
    image: "icons/environment/settlement/bridge-stone.webp",
  });
  const journalId = await gm.evaluate(
    async () => (await foundry.documents.JournalEntry.create({ name: "Courier Guild Charter" })).id,
  );
  const terms = exampleTerms(items);
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    name: "Guild courier delivery",
    categoryId,
    journalId,
    image,
    parameters: [
      { name: "parcels", type: "number" },
      { name: "deliveryNote", type: "text" },
      { name: "route", type: "choice", options: ["City", "Rural"] },
      { name: "dispatch", type: "rollTable", tableId: await seedDeliveryTable(gm) },
    ],
    terms,
  });
  return seedVariations(gm, image, terms, serviceId);
}

async function seedVariations(gm, image, terms, serviceId) {
  const variantId = await catalogRecord(gm, {
    kind: "variant",
    name: "Express delivery",
    serviceId,
    image,
    terms: { price: terms.price },
  });
  for (const [name, overrides] of [
    ["After-hours delivery", { source: terms.source, price: [] }],
    ["Scheduled delivery", {}],
  ]) {
    await catalogRecord(gm, { kind: "variant", serviceId, name, terms: overrides });
  }
  return { serviceId, variantId };
}

async function inspectTerms(pane, gm, items) {
  const button = pane.locator("[data-term-source]").first();
  await expect(button).toHaveAttribute("data-term-source", items.pack);
  await expect(button).toHaveClass(/content-link/);
  await button.press("Enter");
  const sheet = gm.locator(".application.sheet.item").last();
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Close Window" }).click();
}

async function verifyDeletedSource(pane, gm, items) {
  const reward = pane.locator(`[data-term-source="${items.world}"]`);
  await expect(reward).toHaveText("1 Sealed receipt");
  await gm.evaluate(async (uuid) => (await foundry.utils.fromUuid(uuid)).delete(), items.world);
  await reward.click();
  await expect(reward).toHaveCount(0);
  await expect(pane.locator(".invoices-catalog-terms-display")).toContainText("1 Sealed receipt");
}

test("INV-U13 Service and Variation details show rich linked terms, inherited inputs and saved edits", async ({
  world,
}, info) => {
  test.setTimeout(120_000);
  const { gm } = world;
  const items = await sources(gm);
  const { serviceId, variantId } = await seed(gm, items);
  const ledger = await openCatalog(gm);
  const pane = ledger.locator("[data-manager-panel=catalog]");
  await capture(pane, info, "services-grid", 1180);
  await capture(pane, info, "services-grid", 452);
  await pane.locator(`[data-catalog-detail="${serviceId}"]`).click();
  await expect(pane.getByText("sealed parcels", { exact: true })).toHaveJSProperty(
    "tagName",
    "STRONG",
  );
  for (const width of [2440, 1932, 412]) await checkDetailCard(pane, info, width, "service");
  await inspectTerms(pane, gm, items);
  await pane.locator(`[data-catalog-detail="${variantId}"]`).click();
  await expect(pane.locator(".invoices-catalog-inputs")).toContainText("@parcels");
  for (const width of [2440, 412]) await checkDetailCard(pane, info, width, "variation");
  await gm.setViewportSize({ width: 1440, height: 1100 });
  await verifyEditor(pane, info);
  await verifyDeletedSource(pane, gm, items);
  await verifyDeletedTable(pane, gm);
});

async function verifyEditor(pane, info) {
  await pane.locator("[data-catalog-edit-inline]").click();
  await expect(pane.locator("[data-variation-apply]")).toBeVisible();
  await capture(pane, info, "variation-editor", 452);
  await capture(pane, info, "variation-editor", 960);
  await pane.locator("[data-restore-inheritance=price]").click();
  await pane.locator("[data-variation-apply]").click();
  await expect(pane.locator("[data-variation-apply]")).toHaveCount(0);
  await expect(pane.locator(".invoices-variation-terms .invoices-term-source")).toHaveText([
    "Inherited",
    "Inherited",
  ]);
}

test("Variation editor shares the Inputs grid and separates Restore at both widths", async ({
  world,
}, info) => {
  const { gm } = world;
  const { serviceId, variantId } = await seed(gm, await sources(gm));
  const pane = (await openCatalog(gm)).locator("[data-manager-panel=catalog]");
  await pane.locator(`[data-catalog-detail="${serviceId}"]`).click();
  await pane.locator(`[data-catalog-detail="${variantId}"]`).click();
  await pane.locator("[data-catalog-edit-inline]").click();
  await checkEditorLayout(pane, (width) => capture(pane, info, "variation-editor", width));
  await replaceOverrideTable(pane, info, "variation");
  await checkActiveOverrides(pane, info);
});

function exampleTerms(items) {
  const item = {
    kind: "item",
    label: items.itemName,
    path: "system.quantity",
    match: { type: "source", value: items.pack },
  };
  return {
    source: {
      type: "text",
      text:
        "<p>Send <strong>sealed parcels</strong> across the city with a bonded guild courier. Each parcel travels under the guild seal, from the dispatch desk to the recipient’s hands.</p>" +
        "<p>The clerk records the destination and weighs each parcel before departure. Couriers collect from the guildhall at first light and again at midday. A signed receipt returns with the next rider.</p>" +
        "<p>Choose express delivery for a dedicated rider, or request a discreet handoff for a parcel that must arrive without ceremony.</p>",
      format: "html",
    },
    price: [
      { tender: '["actor","system.currency.gp",null,null]', parameter: "parcels" },
      { item, amount: 1 },
    ],
    rewards: [
      { tenderId: '["actor","system.currency.gp",null,null]', amount: 2 },
      { uuid: items.world, amount: 1 },
    ],
  };
}

test("Variation detail distinguishes empty overrides from inherited terms", async ({
  world: { gm },
}) => {
  const items = await sources(gm);
  const { serviceId } = await seed(gm, items);
  const variantId = await catalogRecord(gm, {
    kind: "variant",
    serviceId,
    name: "Complimentary delivery",
    terms: { source: { type: "text", text: "" }, rewards: [] },
  });
  const ledger = await openCatalog(gm);
  await ledger.locator(`[data-catalog-detail="${serviceId}"]`).click();
  await ledger.locator(`[data-catalog-detail="${variantId}"]`).click();
  const card = ledger.locator(".invoices-variation-detail");
  await expect(card.locator(".invoices-term-source")).toHaveText([
    "Description · Overridden",
    "Inherited",
    "Overridden",
  ]);
  await expect(card.locator(".invoices-service-card-profile__overview > p")).toHaveText("None");
  await expect(card.locator(".invoices-variation-terms > div").last()).toContainText("None");
  await expect(card.locator(".invoices-variation-terms")).toContainText(items.itemName);
  await card.locator("[data-card-ancestor]").click();
  await expect(ledger.getByRole("heading", { name: "Guild courier delivery" })).toBeVisible();
});

async function verifyDeletedTable(pane, gm) {
  const input = pane.locator(".invoices-catalog-inputs__entry").filter({ hasText: "dispatch" });
  const link = input.getByRole("link");
  const id = await link.getAttribute("data-input-table");
  await gm.evaluate((tableId) => game.tables.get(tableId).delete(), id);
  await link.press("Enter");
  await expect(link).toHaveCount(0);
  await expect(input).toContainText("Unavailable");
}
