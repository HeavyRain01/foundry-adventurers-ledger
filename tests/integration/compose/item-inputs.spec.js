import { narrowInvoice } from "../helpers/pane-width.js";
import { sendAndOpen } from "../helpers/review.js";
import { sizeComposePane } from "../helpers/compose-pane.js";
import { incoming } from "../helpers/invoice.js";
import { expect, test } from "../helpers/world.js";
import { seedActor } from "../helpers/invoice.js";
import {
  openCatalog,
  openCatalogSection,
  addNamedEntry,
  addParameter,
  serviceDescription,
  openServiceComposer,
  dropCatalogDocument,
  sendService,
} from "../helpers/catalog.js";

async function newspaper(manager, info) {
  await openCatalogSection(manager, "Services");
  await addNamedEntry(manager, "Service", "Daily newspaper", async (editor) => {
    await addParameter(editor, "edition", "item");
    await serviceDescription(editor).fill("Your copy of {{edition}}.");
    const rewards = editor.locator("[data-rewards]");
    await rewards.locator("[data-item-picker]").selectOption("edition");
    await expect(rewards.locator("[data-item-quantity]")).toBeFocused();
    await rewards.locator("[data-item-quantity]").fill("2");
    await editor.evaluate((form) => {
      form.style.inlineSize = "356px";
      form.style.minInlineSize = "356px";
    });
    await editor
      .locator("[data-catalog-parameters]")
      .screenshot({ path: info.outputPath("service.png") });
    await expect(rewards.locator("[data-reward-label]")).toHaveText("edition · Item input");
    expect((await rewards.locator("[data-reward-label]").boundingBox()).height).toBeLessThan(42);
    await rewards.screenshot({ path: info.outputPath("rewards.png") });
  });
}

test("Item inputs resolve each newspaper sale independently", async ({ world }, info) => {
  const { gm } = world;
  const payer = await world.open("Payer");
  const { actorId } = await seedActor(gm);
  const items = await gm.evaluate(async () => {
    const editions = ["Dawn", "Dusk"].map((name) => ({
      name: "Novigrad Post · " + name,
      type: "loot",
      ownership: { default: name === "Dawn" ? 2 : 0 },
    }));
    const documents = await foundry.documents.Item.createDocuments(editions);
    return editions.map(({ name }) => documents.find((doc) => doc.name === name).uuid);
  });
  const manager = await openCatalog(gm);
  await newspaper(manager, info);
  for (const uuid of items) await sell({ manager, actorId, items, uuid, info, payer });
  await expect
    .poll(() =>
      gm.evaluate(async () =>
        (await game.modules.get("adventurers-ledger").api.listInvoices())
          .map(({ snapshot }) => [snapshot.catalog.itemInputs.edition, snapshot.rewards[0].amount])
          .sort(),
      ),
    )
    .toEqual(items.map((uuid) => [uuid, 2]).sort());
});
async function sell({ manager, actorId, items, uuid, info, payer }) {
  const composer = await openServiceComposer(manager, actorId, /^Daily newspaper /);
  await sizeComposePane(composer, 326);
  const slot = composer.locator("[data-item-slot]:visible");
  await expect(slot.locator("[data-item-value]")).toHaveValue("");
  await verifyMissing(composer, slot, info);
  if (uuid === items[0]) await verifyRecovery(composer, slot, info);
  await dropCatalogDocument(slot.locator("[data-item-target]"), items[0]);
  await expect(slot).toContainText("Dawn");
  if (uuid === items[1]) {
    await dropCatalogDocument(slot.locator("[data-item-target]"), uuid);
    await expect(slot).toContainText("Dusk");
  }
  const edition = uuid === items[0] ? "Dawn" : "Dusk";
  await expect(slot.locator("[data-item-usage]")).toHaveText("Used in Description and Rewards");
  await slot.screenshot({ path: info.outputPath(edition + ".png") });
  await expect(composer.locator("[data-description-saved]")).toContainText(edition);
  await composer.getByRole("button", { name: "Review transaction" }).click();
  await sendService(composer);

  const popup = incoming(payer).filter({ hasText: edition });
  const details = popup.locator(".invoices-invoice-pane__description");
  await expect(details).toContainText("Your copy of Novigrad Post · " + edition);
  await expect(details.locator(".invoices-document-link")).toHaveCount(edition === "Dawn" ? 1 : 0);
  await narrowInvoice(popup, 360);
  await details.screenshot({ path: info.outputPath("invoice-" + edition + ".png") });
}

async function verifyRecovery(composer, slot, info) {
  const button = slot.locator("[data-item-target]");
  const uuid = await composer
    .page()
    .evaluate(
      async () => (await foundry.documents.Item.create({ name: "Extra", type: "loot" })).uuid,
    );
  await dropCatalogDocument(slot.locator("[data-item-target]"), uuid);
  await expect(slot).toContainText("Extra");
  await slot.locator("[data-item-clear]").click();
  await expect(button).toBeFocused();
  await slot.screenshot({ path: info.outputPath("focus.png") });
  await expect(slot.locator("select, [data-item-choose]")).toHaveCount(0);
  await dropCatalogDocument(button, uuid);
  await expect(slot).toContainText("Extra");
  await composer
    .page()
    .evaluate(async (id) => (await foundry.utils.fromUuid(id)).delete().then(() => true), uuid);
  await composer.getByRole("button", { name: "Review transaction" }).click();
  await expect(slot.locator("[data-item-target]")).toContainText("Item unavailable");
  await slot.screenshot({ path: info.outputPath("unavailable.png") });
}
async function verifyMissing(composer, slot, info) {
  await composer.getByRole("button", { name: "Review transaction" }).click();
  await expect(slot.locator("[data-item-target]")).toContainText("Drop an Item");
  await expect(slot.locator("[data-item-target]")).toBeFocused();
  await slot.screenshot({ path: info.outputPath("missing.png") });
}

test("Recurring Price reuses the saved edition for both occurrences", async ({ world }, info) => {
  const { gm } = world;
  const { actorId } = await seedActor(gm);
  const uuid = await gm.evaluate(
    async () => (await foundry.documents.Item.create({ name: "Dawn", type: "loot" })).uuid,
  );
  const manager = await openCatalog(gm);
  await openCatalogSection(manager, "Services");
  await addNamedEntry(manager, "Service", "Trade", async (editor) => {
    await addParameter(editor, "edition", "item");
    await serviceDescription(editor).fill("Trade {{edition}}.");
    await editor.locator("[data-catalog-prices] [data-item-picker]").selectOption("edition");
    await editor.evaluate((form) => {
      form.style.inlineSize = "356px";
      form.style.minInlineSize = "356px";
    });
    await editor
      .locator("[data-catalog-prices]")
      .screenshot({ path: info.outputPath("price.png") });
  });
  const composer = await openServiceComposer(manager, actorId, /^Trade /);
  await dropCatalogDocument(composer.locator("[data-item-target]"), uuid);
  await expect(composer.locator("[data-item-target]")).toHaveText("Dawn");
  await schedule(composer, gm);
  await verifySeries(gm, uuid);
});
async function verifySeries(gm, uuid) {
  for (const count of [1, 2]) {
    await gm.evaluate(async () => {
      const [{ timer }] = await game.modules.get("adventurers-ledger").api.listSeries();
      await game.time.advance(timer.due - game.time.worldTime + 1);
    });
    await expect
      .poll(() =>
        gm.evaluate(async () =>
          (await game.modules.get("adventurers-ledger").api.listInvoices()).map(
            ({ snapshot }) => snapshot.lines[0].match.value,
          ),
        ),
      )
      .toEqual(Array(count).fill(uuid));
  }
}

async function schedule(composer, gm) {
  const panel = gm.locator('[data-manager-panel="compose"]');
  await panel.getByRole("radio", { name: "Recurring", exact: true }).check();
  await panel.getByRole("radio", { name: "Hourly", exact: true }).check();
  await panel
    .locator("[data-date=first] input")
    .fill(await panel.locator("[data-date=second] input").inputValue());
  await composer.getByRole("button", { name: "Review transaction" }).click();
  await sendAndOpen(gm.locator(".invoices-review-page:visible"), "Schedule delivery");
  await expect
    .poll(() =>
      gm.evaluate(
        async () => (await game.modules.get("adventurers-ledger").api.listSeries())[0]?.timer,
      ),
    )
    .toBeTruthy();
}
