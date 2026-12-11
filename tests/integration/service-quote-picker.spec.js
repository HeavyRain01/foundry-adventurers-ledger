import { changeNote, seedDeliveryTable } from "./helpers/delivery-table.js";
import { openComposePane, sizeComposePane } from "./helpers/compose-pane.js";
import { selectEntry } from "./helpers/catalog-choice.js";
import { seedActor } from "./helpers/invoice.js";
import { catalogRecord, seedEffect, seedServices, seedVariations } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

async function seedQuote(gm) {
  const { actorId } = await seedActor(gm);
  await seedEffect(gm, actorId);
  const { serviceId } = await seedServices(gm, actorId);
  await seedVariations(gm, serviceId);
  const placeId = await catalogRecord(gm, { kind: "place", name: "North Gate" });
  await catalogRecord(gm, {
    kind: "attachment",
    name: "North Gate courier",
    placeId,
    serviceId,
    terms: {},
  });
  await seedCatalogChoices(gm, serviceId);
}

async function seedCatalogChoices(gm, serviceId) {
  await gm.evaluate(async (id) => {
    const source = JSON.parse(game.journal.get(id).getFlag("adventurers-ledger", "catalogEntry"));
    source.parameters.push(
      { name: "contact", type: "text" },
      { name: "window", type: "choice", options: ["Morning", "Evening"] },
    );
    await game.journal
      .get(id)
      .setFlag("adventurers-ledger", "catalogEntry", JSON.stringify(source));
    await foundry.documents.JournalEntry.createDocuments(
      Array.from({ length: 50 }, (_, index) => {
        const name = "Delivery route " + (index + 1);
        return {
          name,
          flags: { "adventurers-ledger": { catalogEntry: JSON.stringify({ ...source, name }) } },
        };
      }),
    );
  }, serviceId);
}

async function searchCatalog(form, info) {
  const trigger = form.locator("[data-quote-field=serviceId]");
  await trigger.press("Enter");
  const browser = form.locator("[data-quote-browser]");
  const search = browser.getByRole("searchbox");
  await expect(search).toBeFocused();
  await expect(browser.locator("[data-quote-result]")).toHaveCount(48);
  await browser.getByRole("button", { name: "Show more results" }).click();
  await expect(browser.locator("[data-quote-result]")).toHaveCount(51);
  await search.fill("missing service");
  await expect(browser.getByRole("status")).toHaveText("No matching choices");
  await browser.getByRole("button", { name: "Clear search" }).click();
  await browser.screenshot({ path: info.outputPath("catalog-browser.png") });
  await search.press("Escape");
  await expect(trigger).toBeFocused();
  await selectEntry(form, "Service", /^Courier /);
}

async function capture(form, width, info) {
  await sizeComposePane(form, width);
  const panel = form.locator("[data-service-inputs]:visible");
  const positions = await panel
    .locator("label")
    .evaluateAll((fields) => fields.map((field) => field.offsetTop));
  expect(new Set(positions).size).toBe(width === 900 ? 1 : 3);
  await panel.screenshot({ path: info.outputPath("inputs-" + width + ".png") });
  await form
    .locator(".invoices-transaction-details")
    .screenshot({ path: info.outputPath("service-details-" + width + ".png") });
  await form.screenshot({ path: info.outputPath("quote-" + width + ".png") });
}

test("Service quote searches a long catalog and edits and restores each term list independently", async ({
  world,
}, info) => {
  const { gm } = world;
  await seedQuote(gm);
  await gm.evaluate(async () => {
    await game.modules.get("adventurers-ledger").api.openComposer();
  });
  const form = gm.locator('[data-manager-panel="compose"]');
  await form.getByRole("radio", { name: "Service quote", exact: true }).check();
  await searchCatalog(form, info);
  await selectEntry(form, "Place", /^North Gate /);
  await selectEntry(form, "Variant", /^Express /);
  await form.getByRole("spinbutton", { name: "parcel", exact: true }).fill("5");
  const price = await checkRestore(form, info);
  await expect(form.locator("[data-category-picker]")).toHaveCount(0);
  await capture(form, 900, info);
  await capture(form, 322, info);
  await selectEntry(form, "Variant", /^After hours /);
  await expect(price).toHaveValue("");
  await form.locator("[data-quote-field=variantId]").click();
  await form.locator('[data-quote-result=""]').click();
  await expect(price).toHaveValue("5");
});

test("each RollTable updates its own result and the saved description before review", async ({
  world,
}, info) => {
  const { gm } = world;
  await seedActor(gm);
  const tableId = await seedDeliveryTable(gm);
  await seedDispatches(gm, tableId);
  const form = await openComposePane(gm);
  await form.getByRole("radio", { name: "Service quote", exact: true }).check();
  await selectEntry(form, "Service", /^Two dispatches/);
  const saved = form.locator("[data-description-saved]");
  await expect(saved).toHaveText("Use the gate and Use the gate");
  await changeNote(gm, tableId, "<p>Use the stairs</p>");
  await form.locator('[data-input-name="second"] button').press("Enter");
  await expect(saved).toHaveText("Use the gate and Use the stairs");
  await sizeComposePane(form, 882);
  await form
    .locator(".invoices-quote-description-layout")
    .screenshot({ path: info.outputPath("draws-wide.png") });
  await sizeComposePane(form, 326);
  await form
    .locator(".invoices-quote-description-layout")
    .screenshot({ path: info.outputPath("draws-narrow.png") });
});

async function seedDispatches(gm, tableId) {
  await catalogRecord(gm, {
    kind: "service",
    name: "Two dispatches",
    parameters: ["first", "second"].map((name) => ({ name, type: "rollTable", tableId })),
    terms: {
      source: {
        type: "text",
        format: "html",
        text: "<p><strong>{{first}}</strong> and {{second}}</p>",
      },
      price: [{ tender: '["actor","system.currency.gp",null,null]', amount: 1 }],
    },
  });
}

async function checkRestore(form, info) {
  const terms = form.locator(".invoices-transaction-terms");
  const price = terms.locator('[data-catalog-prices] [data-currency-label="gp"]');
  await expect(price).toHaveValue("5");
  await price.fill("8");
  await expect(form.locator("[data-terms-status]")).toBeHidden();
  await expect(form).not.toContainText(/Modified price|Price changed/);
  for (const width of [412, 828]) {
    await sizeComposePane(form, width);
    await terms.screenshot({ path: info.outputPath("modified-" + width + ".png") });
  }
  await terms.locator("[data-reward-remove]").click();
  await terms.getByRole("button", { name: "Restore original price" }).click();
  await expect(price).toHaveValue("5");
  await expect(terms.locator("[data-reward-remove]")).toHaveCount(0);
  await terms.getByRole("button", { name: "Restore original rewards" }).click();
  await expect(terms.locator("[data-reward-remove]")).toHaveCount(1);
  return price;
}
