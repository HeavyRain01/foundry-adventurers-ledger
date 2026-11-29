import { captureUI } from "./helpers/evidence.js";
import { fillRewards } from "./helpers/rewards.js";
import { history, openSettings, seedActor } from "./helpers/invoice.js";
import {
  dndBalances,
  invoicePopup,
  invoiceRecord,
  mixedQuote,
  remainingBalance,
  seedDndItems,
  sendQuote,
} from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

async function retryMixed(gm, payer, actorId, itemId, popup) {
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
  await (await history(payer)).getByRole("button", { name: "Review transaction" }).click();
  await expect(popup.getByText("Insufficient funds or items")).toBeVisible();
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
  await expect(remainingBalance(popup)).toHaveText("5 gp, 2 sp, 6 Guild Voucher, 1 Writ");
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "insufficient" });
  await expectedMixedBalances(gm, seed.actorId, false);
  await retryMixed(gm, payer, seed.actorId, second, popup);
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "paid" });
  await expectedMixedBalances(gm, seed.actorId, true);
});

async function configureTenders(gm, source) {
  await openSettings(gm);
  await gm.getByRole("button", { name: "Configure transaction currencies" }).click();
  const editor = gm.getByRole("dialog", { name: "Configure transaction currencies" });
  const remove = editor.getByRole("button", { name: "Remove" });
  while (await remove.count()) await remove.first().click();
  for (const [index, [label, kind, storage, path]] of [
    ["Experience", "actor", "system.details.xp.value", ""],
    ["Trade voucher", "source", source, "system.quantity"],
    ["Single voucher", "source", source, ""],
    ["Unsupported", "actor", "system.missing", ""],
  ].entries()) {
    await editor.getByRole("button", { name: "Add currency" }).click();
    const row = editor.getByRole("group", { name: "Currency definition" }).nth(index);
    await row.getByLabel("Display label").fill(label);
    await row.getByRole("combobox").selectOption(kind);
    await row.getByLabel("Actor field path, source UUID, or coin unit").fill(storage);
    await row.getByLabel("Item quantity path").fill(path);
  }
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toBeHidden();
}

async function acceptUnsupportedQuote(gm, payer, seed) {
  await sendQuote(
    await mixedQuote(gm, seed, "Unsupported quote", [
      ["Experience", 5],
      ["Unsupported", 1],
    ]),
  );
  await invoicePopup(payer, "Unsupported quote")
    .getByRole("button", { name: "Pay full balance" })
    .click();
  await expect
    .poll(() => invoiceRecord(gm, "Unsupported quote"))
    .toMatchObject({
      status: "invalidCurrency",
    });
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
  const { actorId } = await seedActor(gm);
  const itemId = await gm.evaluate(async () => {
    await game.settings.set("adventurers-ledger", "paymentCurrencies", { definitions: [] });
    const item = await foundry.documents.Item.create({ name: "Trade stamp", type: "loot" });
    return item.id;
  });
  await openSettings(gm);
  await gm.getByRole("button", { name: "Send a transaction" }).click();
  const quote = gm.getByRole("dialog", { name: "Send a transaction" });
  await quote.getByRole("combobox", { name: "Actor", exact: true }).selectOption(actorId);
  const description = "Stamp charge";
  await quote.getByLabel("Description").fill(description);
  await gm.locator('#sidebar-tabs [data-tab="items"]').click();
  await gm.locator(`[data-entry-id="${itemId}"]`).dragTo(quote.locator("[data-item-drop]"));
  await expect(quote.getByText("Trade stamp", { exact: true })).toBeVisible();
  await sendQuote(quote);
  const popup = invoicePopup(payer, description);
  await expect(remainingBalance(popup)).toHaveText("1 Trade stamp");
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "insufficient" });
});
