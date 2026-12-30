import { dropCatalogDocument } from "../helpers/catalog.js";
import { captureUI } from "../helpers/evidence.js";
import { fillRewards } from "../helpers/rewards.js";
import { compose, seedActor } from "../helpers/invoice.js";
import { ledgerDialog, openCurrencies } from "../helpers/manager.js";
import {
  dndBalances,
  invoicePopup,
  invoiceRecord,
  mixedQuote,
  remainingBalance,
  seedDndItems,
  sendQuote,
} from "../helpers/payment.js";
import { expect, test } from "../helpers/world.js";

async function retryMixed(gm, actorId, itemId, popup) {
  await gm.evaluate(
    async ({ actorId, itemId }) => {
      const actor = game.actors.get(actorId);
      const quantity = actor.items.get(itemId).system.quantity;
      const changed = await actor.updateEmbeddedDocuments("Item", [
        { _id: itemId, "system.quantity": quantity + 2 },
      ]);
      if (changed.length !== 1) throw Error("Could not replenish the voucher stack.");
    },
    { actorId, itemId },
  );
  await expect.poll(() => dndBalances(gm, actorId)).toMatchObject({ vouchers: 7 });
  await expect(popup.getByRole("button", { name: "Pay full balance" })).toBeEnabled();
  await popup.getByRole("button", { name: "Pay full balance" }).click();
}

async function expectedMixedBalances(gm, actorId, paid) {
  expect(await dndBalances(gm, actorId)).toMatchObject({
    gp: paid ? 15 : 20,
    sp: paid ? 4 : 6,
    vouchers: paid ? 1 : 5,
    writ: !paid,
  });
}

test("INV-P01 a mixed exact quote checks the entire inventory and retries after replenishment", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const { second, source, writ } = await seedDndItems(gm, seed.actorId);
  const description = "Mixed service";
  const quote = await mixedQuote(gm, seed, description, [
    ["gp", 3],
    ["sp", 2],
    ["gp", 2],
    [{ uuid: source }, 6],
    [{ uuid: writ }, 1],
  ]);
  await captureUI(gm, info, "mixed-quote");
  await sendQuote(quote);
  const popup = invoicePopup(payer, description);
  await expect(remainingBalance(popup)).toContainText([
    /5\/.*gp/,
    /2\/.*sp/,
    /6\/.*Guild Voucher/,
    /1\/.*Writ/,
  ]);
  await expect(popup.getByRole("button", { name: "Pay full balance" })).toBeDisabled();
  await expectedMixedBalances(gm, seed.actorId, false);
  await retryMixed(gm, seed.actorId, second, popup);
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "paid" });
  await expectedMixedBalances(gm, seed.actorId, true);
});

async function configureTenders(gm, source) {
  const editor = await openCurrencies(gm);
  const remove = editor.locator('[data-currency="delete"]');
  await expect(remove.first()).toBeVisible();
  while (await remove.count()) await remove.first().click();
  await editor.locator('[data-currency="save"]').click();
  await expect(editor.locator('[data-currency="save"]')).toBeDisabled();
  for (const [label, kind, storage, path] of [
    ["Experience", "actor", "system.details.xp.value", ""],
    ["Trade voucher", "source", source, "system.quantity"],
    ["Single voucher", "source", source, ""],
    ["Unsupported", "actor", "system.missing", ""],
  ]) {
    await editor.getByRole("button", { name: "New Currency" }).click();
    const row = editor.locator("form");
    await row.getByLabel("Display label").fill(label);
    await row.getByRole("combobox", { name: "Storage", exact: true }).selectOption(kind);
    if (kind === "source") await dropCatalogDocument(row.locator("[data-currency-drop]"), storage);
    else await row.locator('[name="storage"]').fill(storage);
    if (path) await row.getByLabel("Item quantity path").fill(path);
    await row.getByRole("button", { name: "Save changes" }).click();
  }

  await expect(editor.getByRole("button", { name: "Save changes" })).toBeDisabled();
}

async function acceptUnsupportedQuote(gm, payer, seed) {
  await sendQuote(
    await mixedQuote(gm, seed, "Unsupported quote", [
      ["Experience", 5],
      ["Unsupported", 1],
    ]),
  );
  const popup = invoicePopup(payer, "Unsupported quote");
  await expect(popup.getByRole("button", { name: "Pay full balance" })).toBeDisabled();
  await popup.getByRole("button", { name: "Recheck inventory" }).click();
  await expect(popup.getByText("Unavailable", { exact: true })).toBeVisible();
  await popup.locator("[data-card-collection]").click();
}

test("INV-P02 GM definitions support a generic actor field and item-backed tender", async ({
  world,
}) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const { source } = await seedDndItems(gm, seed.actorId);
  await gm.evaluate(
    async (uuid) => (await foundry.utils.fromUuid(uuid)).update({ "system.quantity": 9 }),
    source,
  );
  await configureTenders(gm, source);
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  await acceptUnsupportedQuote(gm, payer, seed);
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 20, xp: 50, vouchers: 5 });
  const description = "Custom tenders";
  const composer = await mixedQuote(gm, seed, description, [
    ["Experience", 5],
    ["Trade voucher", 4],
  ]);
  await fillRewards(composer, [
    ["Experience", 2],
    ["Single voucher", 2],
  ]);
  await sendQuote(composer);
  await invoicePopup(payer, description).getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "paid" });
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 20, xp: 47, vouchers: 3 });
});

test("INV-P06 an item-only quote can be dragged from the Items directory without any configured currency", async ({
  world,
}) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const itemId = await gm.evaluate(async () => {
    await game.settings.set("adventurers-ledger", "paymentCurrencies", { definitions: [] });
    const item = await foundry.documents.Item.create({ name: "Trade stamp", type: "loot" });
    return item.id;
  });
  const description = "Stamp charge";
  const quote = await compose(gm, { ...seed, description });
  const sidebar = ledgerDialog(gm).getByRole("button", {
    name: "Leave room for the Foundry sidebar",
  });
  await sidebar.click();
  await expect(sidebar).toHaveAttribute("aria-pressed", "true");
  await gm.locator('#sidebar-tabs [data-tab="items"]').click();
  await gm.locator(`[data-entry-id="${itemId}"]`).dragTo(quote.locator("[data-item-drop]"));
  await expect(quote.getByText("Trade stamp", { exact: true })).toBeVisible();
  await sendQuote(quote);
  const popup = invoicePopup(payer, description);
  await expect(remainingBalance(popup)).toContainText([/1\/.*Trade stamp/]);
  await expect(popup.getByRole("button", { name: "Pay full balance" })).toBeDisabled();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "pending" });
});
