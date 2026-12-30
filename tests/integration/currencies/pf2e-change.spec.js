import { test, expect } from "../helpers/world.js";
import { invoicePopup, invoiceRecord, mixedQuote, sendQuote } from "../helpers/payment.js";

function purse(gm) {
  return gm.evaluate(async () => {
    const payer = game.users.find((user) => user.name === "Payer");
    const actor = await foundry.documents.Actor.create({
      name: "Tessa",
      type: "character",
      ownership: { [payer.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
    });

    await actor.inventory.addCoins({ gp: 3 });

    return { actorId: actor.id, payerId: payer.id };
  });
}

test("PF2e returns silver change to a player with only whole gold coins", async ({
  world: { gm, open },
}) => {
  const seed = await purse(gm);
  const payer = await open("Payer");
  const description = "River crossing";
  const form = await mixedQuote(gm, seed, description, [
    ["Gold", 2],
    ["Silver", 5],
  ]);

  await sendQuote(form);

  const popup = invoicePopup(payer, description);

  await expect(popup.locator("[data-wallet-paid]")).toHaveText("3 Gold");
  await expect(popup.locator("[data-wallet-change]")).toHaveText("5 Silver");
  await popup.locator('[data-action="accept"]').click();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "paid" });

  const inventory = await gm.evaluate(
    (actorId) =>
      game.actors
        .get(actorId)
        .items.filter((item) => item.isCoinage)
        .map((item) => [item.unit, item.system.quantity]),
    seed.actorId,
  );

  expect(inventory).toEqual([["sp", 5]]);
});
