import { expect, test } from "../helpers/world.js";
import { useOriginalCoins } from "../helpers/invoice.js";
import { fillRewards } from "../helpers/rewards.js";
import { invoicePopup, invoiceRecord, mixedQuote, sendQuote } from "../helpers/payment.js";
import { captureUI } from "../helpers/evidence.js";

test.skip(!process.env.E2E_FOUNDRY_SF2E, "Set the SF2e system fixture path.");

function customer(gm, funds) {
  return gm.evaluate(async (stacks) => {
    const payer = game.users.find((user) => user.name === "Payer");
    const actor = await foundry.documents.Actor.create({
      name: "Nova",
      type: "character",
      ownership: { [payer.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
    });

    for (const stack of stacks) await actor.inventory.addCurrency(stack, { combineStacks: false });

    return { actorId: actor.id, payerId: payer.id };
  }, funds);
}

function wallet(gm, id) {
  return gm.evaluate((actorId) => {
    const actor = game.actors.get(actorId);
    const { credits, upb } = actor.inventory.currency;
    const sticks = actor.itemTypes.treasure
      .filter((item) => item.unit === "credits")
      .map((item) => item.system.price.value.credits)
      .sort((a, b) => a - b);

    return { credits, upb, sticks };
  }, id);
}

test("SF2e spends across credsticks, retains empty sticks and consumes UPB", async ({
  world: { gm, open },
}, info) => {
  const payer = await open("Payer");
  const seed = await customer(gm, [{ credits: 3, upb: 4 }, { credits: 5 }]);
  const title = "Docking fee";
  const form = await mixedQuote(gm, seed, title, [
    ["Credits", 8],
    ["UPB", 2],
  ]);

  await useOriginalCoins(gm);
  await sendQuote(form);

  const popup = invoicePopup(payer, title);

  await expect(popup).toBeVisible();
  await captureUI(payer, info, "sf2e-docking-fee");
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(() => invoiceRecord(gm, title)).toMatchObject({ status: "paid" });
  expect(await wallet(gm, seed.actorId)).toEqual({ credits: 0, upb: 2, sticks: [0, 0] });
});

test("SF2e grants both native currencies to an empty wallet and spends converted funds", async ({
  world: { gm, open },
}) => {
  const payer = await open("Payer");
  const seed = await customer(gm, []);
  const title = "First assignment";
  const form = await mixedQuote(gm, seed, title, []);

  await fillRewards(form, [
    ["Credits", 3],
    ["UPB", 4],
  ]);
  await useOriginalCoins(gm);
  await sendQuote(form);
  await invoicePopup(payer, title).locator('[data-action="accept"]').click();
  await expect.poll(() => invoiceRecord(gm, title)).toMatchObject({ status: "paid" });
  expect(await wallet(gm, seed.actorId)).toEqual({ credits: 3, upb: 4, sticks: [3] });

  const fuel = "Shuttle fuel";

  await sendQuote(await mixedQuote(gm, seed, fuel, [["Credits", 5]]));
  await invoicePopup(payer, fuel).locator('[data-action="accept"]').click();
  await expect.poll(() => invoiceRecord(gm, fuel)).toMatchObject({ status: "paid" });
  expect(await wallet(gm, seed.actorId)).toEqual({ credits: 0, upb: 2, sticks: [0] });
});
