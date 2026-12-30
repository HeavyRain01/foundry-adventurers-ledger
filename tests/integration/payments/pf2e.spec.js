import { reopenInstallment, useOriginalCoins } from "../helpers/invoice.js";
import { sharedSystemQuote } from "../helpers/shared-systems.js";
import { captureUI } from "../helpers/evidence.js";
import {
  invoicePopup,
  invoiceRecord,
  mixedQuote,
  remainingBalance,
  paySelected,
  sendQuote,
} from "../helpers/payment.js";
import { expectRejectedReward, fillRewards } from "../helpers/rewards.js";
import { expect, test } from "../helpers/world.js";

const expectedGrants = ["+2Platinum", "+7Copper", "+2Trade reward"];

function seedInventory(gm) {
  return gm.evaluate(async () => {
    const payer = game.users.find((user) => user.name === "Payer");
    const actor = await foundry.documents.Actor.create({
      name: "Tessa",
      type: "character",
      ownership: { [payer.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
    });
    await actor.inventory.addCoins({ gp: 3, sp: 8 });
    const seal = await foundry.documents.Item.create({ name: "Trade seal", type: "equipment" });
    const first = actor.items.find((item) => item.isCoinage && item.unit === "gp");
    const secondSource = first.toObject();
    delete secondSource._id;
    secondSource.system.quantity = 4;
    await actor.createEmbeddedDocuments("Item", [
      secondSource,
      {
        name: "Trade seal",
        type: "equipment",
        system: { quantity: 1 },
        flags: { core: { sourceId: seal.uuid } },
      },
    ]);
    return { actorId: actor.id, payerId: payer.id, seal: seal.uuid };
  });
}

function inventory(gm, actorId) {
  return gm.evaluate((targetId) => {
    const items = Array.from(game.actors.get(targetId).items);
    return {
      gold: items
        .filter((item) => item.isCoinage && item.unit === "gp")
        .map((item) => item.system.quantity)
        .sort(),
      silver: items.find((item) => item.isCoinage && item.unit === "sp")?.system.quantity,
      seal: items.some((item) => item.name === "Trade seal"),
    };
  }, actorId);
}

test("INV-P03 PF2e uses exact coin denominations across stacks and consumes an owned item", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedInventory(gm);
  expect(await inventory(gm, seed.actorId)).toEqual({ gold: [3, 4], silver: 8, seal: true });
  const description = "Pathfinder commission";
  await sendQuote(
    await mixedQuote(gm, seed, description, [
      ["Gold", 6],
      ["Silver", 3],
      [{ uuid: seed.seal }, 1],
    ]),
  );
  const popup = invoicePopup(payer, description);
  await expect(remainingBalance(popup)).toContainText([
    /6\/.*Gold/,
    /3\/.*Silver/,
    /1\/.*Trade seal/,
  ]);
  await captureUI(payer, info, "pf2e-mixed-invoice");
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "paid" });
  expect(await inventory(gm, seed.actorId)).toEqual({ gold: [1], silver: 5, seal: false });
});

function rewardSources(gm) {
  return gm.evaluate(async () => {
    const sources = await foundry.documents.Item.createDocuments([
      { name: "Trade reward", type: "equipment" },
      { name: "Ceremonial sash", type: "equipment" },
      { name: "Banner boon", type: "effect" },
      { name: "Festival boon", type: "effect" },
    ]);
    return sources.map(({ uuid }) => ({ uuid }));
  });
}

function seedSecondCharge(gm, actorId) {
  return gm.evaluate(async (targetId) => {
    const permit = await foundry.documents.Item.create({ name: "Trade permit", type: "equipment" });
    const actor = game.actors.get(targetId);
    await actor.createEmbeddedDocuments("Item", [
      { name: permit.name, type: permit.type, flags: { core: { sourceId: permit.uuid } } },
    ]);
    return permit.uuid;
  }, actorId);
}

function rewardedInventory(gm, actorId) {
  return gm.evaluate((targetId) => {
    const items = game.actors.get(targetId).items;
    return {
      copper: items.find((item) => item.isCoinage && item.unit === "cp")?.system.quantity,
      platinum: items.find((item) => item.isCoinage && item.unit === "pp")?.system.quantity,
      reward: items.find((item) => item.name === "Trade reward")?.system.quantity,
      sash: items.find((item) => item.name === "Ceremonial sash")?.system.quantity,
      permit: items.some((item) => item.name === "Trade permit"),
      effects: items
        .filter((item) => item.type === "effect")
        .map((item) => item.name)
        .sort(),
    };
  }, actorId);
}

async function sendPf2eTrade(gm, seed, description) {
  const [item, sash, banner, festival] = await rewardSources(gm);
  const permit = await seedSecondCharge(gm, seed.actorId);
  const composer = await mixedQuote(gm, seed, description, [
    ["Gold", 6],
    ["Silver", 3],
    [{ uuid: seed.seal }, 1],
    [{ uuid: permit }, 1],
  ]);
  await fillRewards(composer, [
    ["Copper", 7],
    ["Platinum", 2],
    [item, 2],
    [sash, 1],
    [banner, 1],
    [festival, 1],
  ]);
  await useOriginalCoins(gm);
  await sendQuote(composer);
}

async function payPf2eInstallment(gm, payer, popup, description, actorId) {
  await paySelected(popup, [
    [/^Gold /, 4],
    [/^Trade seal /, 1],
  ]);
  await expect
    .poll(() => invoiceRecord(gm, description))
    .toMatchObject({
      status: "partial",
      contributions: [{ amounts: [4, 0, 1, 0] }],
    });
  expect(await inventory(gm, actorId)).toEqual({ gold: [3], silver: 8, seal: false });
  expect(await rewardedInventory(gm, actorId)).toEqual({
    copper: undefined,
    platinum: undefined,
    reward: undefined,
    sash: undefined,
    permit: true,
    effects: [],
  });
  await reopenInstallment(payer);
}

test("TX-R03 PF2e grants exact currencies, items, and native effects on the final installment", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedInventory(gm);
  const description = "Pathfinder exchange";
  await sendPf2eTrade(gm, seed, description);
  const popup = invoicePopup(payer, description);
  await expect(popup.locator(".invoices-reward-indicator")).toContainText(expectedGrants);
  await captureUI(payer, info, "pf2e-mixed-transaction");
  await payPf2eInstallment(gm, payer, popup, description, seed.actorId);
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect
    .poll(() => invoiceRecord(gm, description))
    .toMatchObject({
      status: "paid",
      contributions: [{ amounts: [4, 0, 1, 0] }, { amounts: [2, 3, 0, 1] }],
    });
  expect(await inventory(gm, seed.actorId)).toEqual({ gold: [1], silver: 5, seal: false });
  expect(await rewardedInventory(gm, seed.actorId)).toEqual({
    copper: 7,
    platinum: 2,
    reward: 2,
    sash: 1,
    permit: false,
    effects: ["Banner boon", "Festival boon"],
  });
});

test("TX-R05 PF2e rejects a kit reward before sending the transaction", async ({ world }) => {
  const { gm } = world;
  const seed = await seedInventory(gm);
  const uuid = await gm.evaluate(
    async () => (await foundry.documents.Item.create({ name: "Trade kit", type: "kit" })).uuid,
  );
  const composer = await mixedQuote(gm, seed, "Equipment kit exchange", [["Gold", 2]]);
  await expectRejectedReward(composer, uuid);
  expect(await invoiceRecord(gm, "Equipment kit exchange")).toBeNull();
  expect(await inventory(gm, seed.actorId)).toEqual({ gold: [3, 4], silver: 8, seal: true });
});

test("Shared lodging splits PF2e gold stacks between two Actors", async ({ world }) =>
  sharedSystemQuote(world));
