import { transactionReview } from "./helpers/review.js";
import { captureUI } from "./helpers/evidence.js";
import { compose, historyRecord, seedActor } from "./helpers/invoice.js";
import { openManager } from "./helpers/manager.js";
import {
  invoicePopup,
  invoiceRecord,
  mixedQuote,
  seedDndItems,
  sendQuote,
} from "./helpers/payment.js";
import { fillRewards } from "./helpers/rewards.js";
import { expect, test } from "./helpers/world.js";

function rewardSources(gm) {
  return gm.evaluate(async () => {
    const vendor = await foundry.documents.Actor.create({ name: "Reward vendor", type: "npc" });
    const effects = await vendor.createEmbeddedDocuments("ActiveEffect", [
      { name: "Guild blessing", type: "base" },
      { name: "Festival favor", type: "base" },
    ]);
    const items = await foundry.documents.Item.createDocuments([
      { name: "Ceremonial token", type: "loot", system: { quantity: 1 } },
      { name: "Guild rank", type: "feat" },
    ]);
    return {
      items: items.map(({ uuid }) => ({ uuid })),
      effects: effects.map(({ uuid }) => ({ uuid })),
    };
  });
}

function holdings(gm, actorId) {
  return gm.evaluate((targetId) => {
    const actor = game.actors.get(targetId);
    return {
      gp: actor.system.currency.gp,
      sp: actor.system.currency.sp,
      vouchers: actor.items
        .filter((item) => item.name === "Guild Voucher")
        .reduce((sum, item) => sum + item.system.quantity, 0),
      writ: actor.items.some((item) => item.name === "Writ"),
      token: actor.items.find((item) => item.name === "Ceremonial token")?.system.quantity,
      ranks: actor.items.filter((item) => item.name === "Guild rank").length,
      effects: actor.effects.map((effect) => effect.name).sort(),
    };
  }, actorId);
}

async function sendTrade(gm, seed, sources, info) {
  const charges = await seedDndItems(gm, seed.actorId);
  const composer = await mixedQuote(gm, seed, "Guild exchange", [
    ["gp", 4],
    ["sp", 2],
    [{ uuid: charges.source }, 3],
    [{ uuid: charges.writ }, 1],
  ]);
  await fillRewards(composer, [
    ["gp", 2],
    ["sp", 3],
    [sources.items[0], 2],
    [sources.items[1], 2],
    [sources.effects[0], 1],
    [sources.effects[1], 1],
  ]);
  await composer.getByRole("button", { name: /Preview quote|Review transaction/ }).click();
  const preview = transactionReview(composer).locator(".invoices-invoice-reward-circles");
  await expect(preview).toBeVisible();
  await preview.scrollIntoViewIfNeeded();
  await captureUI(gm, info, "mixed-transaction-preview");
  await sendQuote(composer);
}

async function assertTrade(gm, payer, seed, info) {
  const popup = invoicePopup(payer, "Guild exchange");
  await expect(popup.locator(".invoices-reward-indicator")).toContainText([
    "+2gp",
    "+3sp",
    "+2Ceremonial token",
    "+2Guild rank",
  ]);
  await captureUI(payer, info, "mixed-transaction");
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(() => invoiceRecord(gm, "Guild exchange")).toMatchObject({ status: "paid" });
  expect(await holdings(gm, seed.actorId)).toEqual({
    gp: 18,
    sp: 7,
    vouchers: 2,
    writ: false,
    token: 2,
    ranks: 2,
    effects: ["Festival favor", "Guild blessing"],
  });
}

test("TX-R01 grants dnd5e items and Active Effects from frozen terms alongside charges", async ({
  world,
}, info) => {
  const { gm, open, rejoin } = world;
  const seed = await seedActor(gm);
  const sources = await rewardSources(gm);
  const payer = await open("Payer");
  const bystander = await open("Bystander");
  await sendTrade(gm, seed, sources, info);
  await gm.evaluate(async ({ items, effects }) => {
    await (await foundry.utils.fromUuid(items[0].uuid)).update({ name: "Renamed token" });
    await (await foundry.utils.fromUuid(effects[0].uuid)).delete();
  }, sources);
  await assertTrade(gm, payer, seed, info);
  await expect(invoicePopup(bystander, "Guild exchange")).toHaveCount(0);
  expect(
    await bystander.evaluate(() => game.modules.get("adventurers-ledger").api.listInvoices()),
  ).toEqual([]);
  await rejoin(payer, "Payer");
  const reopened = await historyRecord(payer, "Guild exchange");
  const granted = reopened.locator('[data-history-term-target="rewards"] + dd');
  await expect(granted).toContainText("2 Ceremonial token");
  await expect(granted).toContainText("Guild blessing");
  await captureUI(payer, info, "reopened-reward-history");
  await verifyRewardStatistics(gm);
});

async function verifyRewardStatistics(gm) {
  const manager = await openManager(gm);
  await manager.getByRole("button", { name: "Statistics" }).click();
  await manager.getByRole("radio", { name: "Rewards", exact: true }).check();
  const totals = manager.locator(".invoices-tender-totals");
  await expect(totals).toContainText("2.3 Gold");
  await expect(totals).toContainText("1 Guild blessing");
}

test("TX-R02 reward-only quotes reject missing sources and fulfill explicitly", async ({
  world,
}) => {
  const { gm, open } = world;
  const seed = await seedActor(gm);
  const payer = await open("Payer");
  await gm.waitForFunction(() => {
    const recipient = game.users.find((user) => user.name === "Payer");
    return Object.keys(recipient.getFlag("adventurers-ledger", "publicKeys") ?? {}).length > 0;
  });
  const composer = await compose(gm, { ...seed, description: "Welcome gift", amount: "" });
  await composer.locator("[data-rewards] [data-term-drop]").click();
  const picker = gm.locator("#adventurers-ledger-item-picker");
  await picker.locator('[name="itemUuid"]').fill("Item.Missing000000000");
  await picker.locator('[name="itemUuid"]').press("Enter");
  await expect(gm.locator("#notifications")).toContainText("Check each reward source");
  await expect(composer.locator("[data-reward-lines] > div")).toHaveCount(0);
  await picker.locator('[data-action="close"]').click();
  await fillRewards(composer, [["gp", 3]]);
  await sendQuote(composer);
  expect(await holdings(gm, seed.actorId)).toMatchObject({ gp: 20 });
  const popup = invoicePopup(payer, "Welcome gift");
  await expect(popup.getByText("Granted together when you accept.")).toBeVisible();
  await popup.getByRole("button", { name: "Accept" }).click();
  await expect.poll(() => invoiceRecord(gm, "Welcome gift")).toMatchObject({ status: "paid" });
  expect(await holdings(gm, seed.actorId)).toMatchObject({ gp: 23 });
});

async function interruptReward(gm, payer, seed, sources) {
  const composer = await compose(gm, { ...seed, description: "Interrupted grant", amount: 4 });
  await fillRewards(composer, [
    [sources.items[0], 2],
    [sources.effects[0], 1],
  ]);
  await sendQuote(composer);
  await gm.evaluate(() => {
    Hooks.once("preCreateActiveEffect", () => false);
  });
  await invoicePopup(payer, "Interrupted grant")
    .getByRole("button", { name: "Pay full balance" })
    .click();
  await expect
    .poll(() => invoiceRecord(gm, "Interrupted grant"))
    .toMatchObject({ status: "processing", payment: { confirmed: 2 } });
}

test("TX-R04 interrupted reward creation stays in review across restart without replay", async ({
  world,
  server,
}, info) => {
  test.setTimeout(180_000);
  const { gm, open, rejoin } = world;
  const seed = await seedActor(gm);
  const payer = await open("Payer");
  await interruptReward(gm, payer, seed, await rewardSources(gm));
  await server.restart();
  await rejoin(gm, "Gamemaster");
  await gm.waitForFunction(() => game.ready && game.users.activeGM?.id === game.user.id);
  const record = await historyRecord(gm, "Interrupted grant");
  await record.getByText("Review payment writes").click();
  await expect(record.getByText("0 → 2 planned · 2 now · Write confirmed")).toBeVisible();
  await expect(record.getByText("0 → 1 planned · 0 now · Write unconfirmed")).toBeVisible();
  await captureUI(gm, info, "interrupted-grant-review");
  expect(await holdings(gm, seed.actorId)).toMatchObject({ gp: 16, token: 2, effects: [] });
});
