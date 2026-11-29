import { captureUI } from "./helpers/evidence.js";
import { history, openSettings } from "./helpers/invoice.js";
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

async function openCurrencies(gm) {
  await openSettings(gm);
  const name = "Configure transaction currencies";
  await gm.getByRole("button", { name }).click();
  return gm.getByRole("dialog", { name });
}

async function verifyDefaults(gm) {
  const editor = await openCurrencies(gm);
  const labels = editor.getByLabel("Display label");
  const fields = editor.getByLabel("Actor field path, source UUID, or coin unit");
  const units = ["crown", "oren", "floren", "lintar", "ducat", "bizant", "falsecoin"];
  const names = ["Crown", "Oren", "Floren", "Lintar", "Ducat", "Bizant", "FalseCoin"];
  await expect(labels).toHaveCount(units.length);
  for (const [index, unit] of units.entries()) {
    await expect(fields.nth(index)).toHaveValue(`system.currency.${unit}`);
    await expect(labels.nth(index)).toHaveValue(names[index]);
  }
  await labels.first().fill("Custom crown");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toBeHidden();
  await openCurrencies(gm);
  await expect(labels.first()).toHaveValue("Custom crown");
  await editor.getByRole("button", { name: "Restore system defaults" }).click();
  await expect(editor).toBeHidden();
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
  await verifyDefaults(gm);
  const payer = await open("Payer");
  const seed = await seedWallet(gm);
  const initial = { crown: 12, oren: 2, floren: 0, lintar: 0, ducat: 0, bizant: 0, falsecoin: 9 };
  expect(await wallet(gm, seed.actorId)).toEqual(initial);
  const description = "Vesna's commission";
  await sendExchange(gm, seed, description);
  const popup = invoicePopup(payer, description);
  const pay = popup.getByRole("button", { name: "Pay full balance" });
  await expect(remainingBalance(popup)).toHaveText("5 Crown, 3 Oren");
  await captureUI(payer, info, "witcher-mixed-currency-transaction");
  await pay.click();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "insufficient" });
  expect(await wallet(gm, seed.actorId)).toEqual(initial);
  await gm.evaluate(
    (id) => game.actors.get(id).update({ "system.currency.oren": 3 }),
    seed.actorId,
  );
  await (await history(payer)).getByRole("button", { name: "Review transaction" }).click();
  await expect(popup.getByText("Insufficient funds or items")).toBeVisible();
  await pay.click();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "paid" });
  expect(await wallet(gm, seed.actorId)).toEqual({ ...initial, crown: 7, oren: 0, floren: 4 });
});
