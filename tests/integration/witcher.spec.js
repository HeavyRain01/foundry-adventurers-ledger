import { sharedSystemQuote } from "./helpers/shared-systems.js";
import { fractionalCatalog } from "./helpers/fractional-catalog.js";
import { fractionalExpression } from "./helpers/fractional-expression.js";
import { fractionalWitcher } from "./helpers/fractional-witcher.js";
import { captureUI } from "./helpers/evidence.js";
import { localizedWitcherStatistics, witcherStatistics } from "./helpers/witcher-statistics.js";
import { verifyCurrencyIcon } from "./helpers/currency-icons.js";
import { openCurrencies } from "./helpers/manager.js";
import {
  invoicePopup,
  invoiceRecord,
  mixedQuote,
  remainingBalance,
  sendQuote,
} from "./helpers/payment.js";
import { fillRewards } from "./helpers/rewards.js";
import { expect, test } from "./helpers/world.js";

test.skip(!process.env.E2E_FOUNDRY_WITCHER, "Set the pinned Witcher system fixture path.");

test("Fractional expressions settle a charge and rolled reward in hundredths", async ({ world }) =>
  fractionalExpression(world, seedWallet, wallet));

test("Currency lookup finds Witcher Actor balances and Item quantities", async ({ world }) => {
  const pane = await openCurrencies(world.gm);
  await pane.getByRole("button", { name: "Edit Crown" }).click();
  const actor = pane.getByLabel("Actor field path");
  await actor.fill("currency.cro");
  await pane.getByRole("option", { name: /system\.currency\.crown/ }).click();
  await expect(actor).toHaveValue("system.currency.crown");
  await pane.getByRole("combobox", { name: "Storage", exact: true }).selectOption("source");
  const item = pane.getByLabel("Item quantity path");
  await item.fill("system.quantity");
  await item.press("ArrowDown");
  const suggestions = pane.getByRole("listbox");
  await expect(suggestions.getByRole("option", { selected: true })).toContainText(
    "system.quantity",
  );
  await item.press("Enter");
  await expect(item).toHaveValue("system.quantity");
});

test("10.7f converts Witcher reward totals and reconciles all seven days", async ({
  world,
}, info) => {
  test.setTimeout(120000);
  await witcherStatistics(world, info);
});

test("Witcher Statistics displays current Russian currency labels for historical rewards", async ({
  world,
}, info) => {
  await localizedWitcherStatistics(world.gm, info);
});

test("INV-P10 Witcher currency icon can be changed, reloaded, and reset", async ({
  world,
}, info) => {
  await verifyCurrencyIcon(
    world.gm,
    info,
    "system.currency.crown",
    "icons/commodities/currency/coin-embossed-crown-gold.webp",
  );
});

async function verifyDefaults(gm) {
  const editor = await openCurrencies(gm);
  const rows = editor.locator("[data-currency-row]");
  const units = ["crown", "oren", "floren", "lintar", "ducat", "bizant", "falsecoin"];
  const names = ["Crown", "Oren", "Floren", "Lintar", "Ducat", "Bizant", "FalseCoin"];
  await expect(rows).toHaveCount(units.length);
  for (const [index, unit] of units.entries()) {
    await expect(rows.nth(index)).toContainText(`system.currency.${unit}`);
    await expect(rows.nth(index)).toContainText(names[index]);
  }
  await rows.first().getByRole("button", { name: "Edit Crown" }).click();
  await editor.getByLabel("Display label").fill("Custom crown");
  await editor.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(editor.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await expect(rows.first()).toContainText("Custom crown");
  await editor.getByRole("button", { name: "Restore system defaults" }).click();
  await editor.getByRole("button", { name: "Restore system defaults" }).click();
  await expect(rows.first()).toContainText("Crown");
}

function seedWallet(gm) {
  return gm.evaluate(async () => {
    const payer = game.users.find((user) => user.name === "Payer");
    const actor = await foundry.documents.Actor.create({
      name: "Vesna",
      type: "character",
      ownership: { [payer.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
      system: { currency: { crown: 12, oren: 2, falsecoin: 9 } },
    });
    return { actorId: actor.id, payerId: payer.id };
  });
}

function wallet(gm, actorId) {
  return gm.evaluate((id) => game.actors.get(id).toObject().system.currency, actorId);
}

async function seedAlchemy(gm, actorId) {
  return gm.evaluate(async (id) => {
    const pack = await foundry.documents.collections.CompendiumCollection.createCompendium({
      name: "alchemy",
      label: "Alchemy",
      type: "Item",
    });
    const [powder] = await foundry.documents.Item.createDocuments(
      [{ name: "Base Powder", type: "alchemical", system: { quantity: "1" } }],
      { pack: pack.collection },
    );
    const [stack] = await game.actors.get(id).createEmbeddedDocuments("Item", [
      {
        name: powder.name,
        type: powder.type,
        system: { quantity: "4" },
        flags: { core: { sourceId: powder.uuid } },
      },
    ]);
    return { uuid: powder.uuid, stackId: stack.id };
  }, actorId);
}

test("Witcher mixed compendium items review and settle string stack quantities", async ({
  world,
}) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedWallet(gm);
  const powder = await seedAlchemy(gm, seed.actorId);
  const description = "Alchemy exchange";
  const form = await mixedQuote(gm, seed, description, [
    ["Crown", 5],
    [powder, 1],
  ]);
  await fillRewards(form, [
    ["Floren", 5],
    [powder, 2],
  ]);
  await form.getByRole("button", { name: "Review transaction" }).click();
  const review = gm.getByRole("dialog", { name: "Review transaction" });
  await expect(review.locator("[data-charge-ratio]")).toHaveText(["5/12", "1/4"]);
  await expect(review.locator(".invoices-reward-indicator")).toContainText(["+5", "+2"]);
  await sendQuote(form);
  await invoicePopup(payer, description).getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "paid" });
  expect(await wallet(gm, seed.actorId)).toMatchObject({ crown: 7, floren: 5 });
  expect(await powderStacks(gm, seed.actorId)).toEqual([[powder.stackId, "5"]]);
});

function powderStacks(gm, actorId) {
  return gm.evaluate(
    (id) =>
      game.actors
        .get(id)
        .items.filter((item) => item.name === "Base Powder")
        .map((item) => [item.id, item.toObject().system.quantity]),
    actorId,
  );
}

async function sendExchange(gm, seed, description) {
  const quote = await mixedQuote(gm, seed, description, [
    ["Crown", 5],
    ["Oren", 3],
  ]);
  await fillRewards(quote, [["Floren", 4]]);
  await sendQuote(quote);
}

test("INV-P07 Witcher defaults charge exact denominations and grant currency rewards", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const seed = await seedWallet(gm);
  await verifyDefaults(gm);
  const payer = await open("Payer");
  const initial = { crown: 12, oren: 2, floren: 0, lintar: 0, ducat: 0, bizant: 0, falsecoin: 9 };
  expect(await wallet(gm, seed.actorId)).toEqual(initial);
  const description = "Vesna's commission";
  await sendExchange(gm, seed, description);
  const popup = invoicePopup(payer, description);
  const pay = popup.getByRole("button", { name: "Pay full balance" });
  await expect(remainingBalance(popup)).toContainText([/5\/.*Crown/, /3\/.*Oren/]);
  await captureUI(payer, info, "witcher-mixed-currency-transaction");
  await expect(pay).toBeDisabled();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "pending" });
  expect(await wallet(gm, seed.actorId)).toEqual(initial);
  await gm.evaluate(
    (id) => game.actors.get(id).update({ "system.currency.oren": 3 }),
    seed.actorId,
  );
  await expect(pay).toBeEnabled();
  await pay.click();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "paid" });
  expect(await wallet(gm, seed.actorId)).toEqual({ ...initial, crown: 7, oren: 0, floren: 4 });
});

test("Fractional Witcher currency persists on issue and settles in two payments", async ({
  world,
}, info) => fractionalWitcher(world, info, seedWallet, wallet));

test("Fractional Witcher Service, variation, Place and transaction overrides", async ({
  world,
}, info) => {
  const seed = await seedWallet(world.gm);
  await fractionalCatalog(world.gm, seed.actorId, info);
});

test("Shared lodging splits fractional Witcher crowns between two Actors", async ({ world }) =>
  sharedSystemQuote(world));
