import {
  seedBeads,
  lootStacks,
  checkGroupedLoot,
  checkPublicItems,
  exchangeItems,
  checkRewardLayout,
  checkLootHistory,
} from "../helpers/rewards.js";
import { dropCatalogDocument } from "../helpers/catalog.js";
import { narrowInvoice } from "../helpers/pane-width.js";
import { reopenInstallment, compose, sendOneOff } from "../helpers/invoice.js";
import { seedActor, historyRecord } from "../helpers/invoice.js";
import { invoicePopup, paySelected, invoiceRecord } from "../helpers/payment.js";
import { expect, test } from "../helpers/world.js";

async function sendLoot({ actorId, payerId }) {
  const root = "/modules/adventurers-ledger/scripts/";
  const { createRepository } = await import(root + "runtime/invoices/invoice-repository.js");
  const { createVault } = await import(root + "infrastructure/persistence/invoice-vault.js");
  const invoices = await import(root + "domains/transactions/invoices/invoice-service.js");
  const clock = { capture: () => undefined, scheduleCalendar: () => null };
  const service = invoices.createInvoiceService(createRepository(createVault(), clock));
  const items = await foundry.documents.Item.createDocuments(
    ["Amber bead", "Jade ring"].map((name) => ({ name, type: "loot" })),
  );
  const table = await foundry.documents.RollTable.create({
    name: "Amber cache",
    formula: "1d1",
    results: items.map((item) => ({ type: "document", documentUuid: item.uuid, range: [1, 1] })),
  });
  const details = {
    actorId,
    recipientId: payerId,
    description: "Sealed treasure",
    playerAlert: "open",
    selections: [],
    rewardSelections: [{ lootTableUuid: table.uuid, pulls: 3, amount: 2 }],
  };
  const { snapshot } = await service.preview(details);
  const error = await service.issue(details, snapshot);
  const sourceId = items.find((item) => item.name === "Amber bead").uuid;

  await table.delete();
  for (const item of items) await item.delete();

  return { sourceId, error, preview: snapshot.rewards[0].kind };
}

test("Item loot survives removing the source and grants on acceptance", async ({ world }, info) => {
  const seed = await seedActor(world.gm);
  const player = await world.open("Payer");
  const quantity = () => world.gm.evaluate(lootStacks, seed.actorId);
  const { sourceId, ...result } = await world.gm.evaluate(sendLoot, seed);

  expect(result).toEqual({ error: null, preview: "loot" });
  await world.gm.evaluate(seedBeads, { actorId: seed.actorId, sourceId });
  expect(await quantity()).toEqual([["Amber bead", 4]]);

  const popup = invoicePopup(player, "Sealed treasure");

  await player.emulateMedia({ reducedMotion: "reduce" });
  await resizeInvoice(popup, 360);
  await popup.screenshot({ path: info.outputPath("accept-360.png") });
  await expect(popup.locator(".invoices-reward-seal")).toHaveCount(1);
  await expect(popup).not.toContainText("Amber bead");
  await popup.getByRole("button", { name: "Accept rewards" }).click();
  await checkGroupedLoot(popup, 2);
  await popup.screenshot({ path: info.outputPath("accepted.png") });
  await expect.poll(quantity).toEqual([
    ["Amber bead", 10],
    ["Jade ring", 6],
  ]);
});

async function createTable() {
  const items = await foundry.documents.Item.createDocuments(
    ["Amber bead", "Jade ring"].map((name) => ({ name, type: "loot" })),
  );
  const table = await foundry.documents.RollTable.create({
    name: "Sunken treasury",
    formula: "1d1",
    results: items.map((item) => ({ type: "document", documentUuid: item.uuid, range: [1, 1] })),
  });

  return { uuid: table.uuid, bead: items.find((item) => item.name === "Amber bead").uuid };
}

async function secretDraft(gm, seed, { uuid, bead }, info) {
  const form = await compose(gm, { ...seed, description: "Guild exchange", amount: 5 });
  const section = form.locator("[data-rewards]");

  await section.evaluate((root) => {
    root.style.width = "324px";
  });
  await expect(section.getByRole("combobox", { name: "Add currency" })).toHaveCount(0);
  await section.locator("[data-currency-label=gp]").fill("10");

  const seal = await gm.evaluate(
    async () => (await foundry.documents.Item.create({ name: "Guild seal", type: "loot" })).uuid,
  );

  await dropCatalogDocument(section.locator("[data-term-drop]"), seal);
  await section.getByRole("checkbox", { name: /Guild seal/ }).check();
  for (const source of [seal, bead, uuid])
    await dropCatalogDocument(section.locator("[data-term-drop]"), source);
  await section.getByLabel("Pulls").fill("3");
  await section.getByLabel("Qty each").fill("2");
  await expect(section.locator("[data-loot-name]")).toHaveText("Sunken treasury");
  await section.screenshot({ path: info.outputPath("editor.png") });
  await section.evaluate((root) => {
    root.style.width = "";
  });
  await checkRewardLayout(section, info);
  await form.getByRole("button", { name: "Review transaction" }).click();

  const preview = gm.locator(".invoices-review-page:visible");

  await checkPublicItems(preview);
  await preview.screenshot({ path: info.outputPath("preview.png") });
  await sendOneOff(form);
}

test("a selected Item and grouped table loot reveal only after payment", async ({
  world,
}, info) => {
  const seed = await seedActor(world.gm);
  const table = await world.gm.evaluate(createTable);
  const player = await world.open("Payer");

  await player.emulateMedia({ reducedMotion: "no-preference" });
  await secretDraft(world.gm, seed, table, info);

  const popup = invoicePopup(player, "Guild exchange");

  await checkPublicItems(popup);
  await resizeInvoice(popup, 594);
  await popup.screenshot({ path: info.outputPath("sealed.png") });
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect(popup).toHaveAttribute("data-grant", "opening");
  await expect(popup).toContainText("Settled");
  await checkGroupedLoot(popup, 4, exchangeItems);

  const stacks = await world.gm.evaluate(lootStacks, seed.actorId);

  expect(stacks).toEqual([...exchangeItems].sort());
  await popup.screenshot({
    style: "#notifications{visibility:hidden}",
    path: info.outputPath("granted.png"),
    animations: "disabled",
  });
  await popup.getByRole("button", { name: "Done" }).click();
  await expect(popup).toHaveCount(0);
  await checkLootHistory(world.gm, info, "gm-history");
  await checkLootHistory(player, info, "player-history");
});

async function resizeInvoice(popup, width) {
  await popup
    .page()
    .locator("#notifications .notification")
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
  await narrowInvoice(popup, width);
}

async function invalidTable() {
  const table = await foundry.documents.RollTable.create({
    name: "Rumours",
    formula: "1d1",
    results: [{ type: "text", description: "A story", range: [1, 1] }],
  });

  return table.uuid;
}

test("an invalid table can be replaced and partial payment keeps the roll sealed", async ({
  world,
}) => {
  const seed = await seedActor(world.gm);
  const { uuid } = await world.gm.evaluate(createTable);
  const invalid = await world.gm.evaluate(invalidTable);
  const player = await world.open("Payer");
  const description = "Sealed exchange";
  const form = await compose(world.gm, { ...seed, description, amount: 5 });

  await replaceTable(form, invalid, uuid);
  await sendOneOff(form);
  await finishPartial(player, world.gm, description);
});

async function replaceTable(form, invalid, uuid) {
  const section = form.locator("[data-rewards]");

  await section.locator("[data-currency-amount]:visible").first().fill("1");
  await section.locator("[data-secret-reward]:visible").first().check();
  await dropCatalogDocument(section.locator("[data-term-drop]"), invalid);
  await expect(section.locator("[data-loot-invalid]")).toHaveCount(1);
  await expect(section.getByLabel("Pulls")).toHaveValue("1");
  await section.getByLabel("Pulls").fill("2");
  await section.getByLabel("Qty each").fill("3");
  await expect(form.getByRole("button", { name: "Review transaction" })).toBeDisabled();

  const target = section.locator("[data-term-drop]");

  await expect(target).toHaveText("Drop a replacement RollTable here");
  await target.focus();
  await target.evaluate((zone, value) => {
    const clipboardData = new DataTransfer();

    clipboardData.setData("text/plain", value);
    zone.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true }));
  }, uuid);
  await expect(section.locator("[data-loot-invalid]")).toHaveCount(0);
  await expect(target).toHaveText("Drop an Item, Effect or RollTable here");
  await expect(section.getByLabel("Pulls")).toHaveValue("2");
  await expect(section.getByLabel("Qty each")).toHaveValue("3");
}

async function finishPartial(player, gm, description) {
  const popup = invoicePopup(player, description);

  await paySelected(popup, [[/ · Gold$/, 3]]);
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "partial" });

  const gmRow = await historyRecord(gm, description);

  await expect(gmRow).toContainText("6 Amber bead");

  const row = await historyRecord(player, description);

  await expect(row).toContainText("2 sealed");
  await expect(row).not.toContainText("Amber bead");
  await reopenInstallment(player);
  await expect(popup.locator(".invoices-reward-seal")).toHaveCount(2);
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect(popup).toContainText("Amber bead");
}
