import { expect } from "./world.js";
import { mixedQuote } from "./payment.js";
import { chooseRecipient } from "./recipients.js";
import { root, send, click, ledger } from "./shared-flow.js";

function wallets(gm) {
  return gm.evaluate(async () => {
    const payer = game.users.find((user) => user.name === "Payer");
    const pf2e = game.system.id === "pf2e";
    const ids = [];
    for (const [name, balance] of [
      ["Mira", 9],
      ["Elin", 11],
    ]) {
      const actor = await foundry.documents.Actor.create({
        name,
        type: "character",
        ownership: { [payer.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
        ...(pf2e ? {} : { system: { currency: { crown: balance } } }),
      });
      if (pf2e) await actor.inventory.addCoins({ gp: balance });
      ids.push(actor.id);
    }
    return { payerId: payer.id, actorId: ids[0], ids, pf2e };
  });
}

function funds(gm, ids) {
  return gm.evaluate(
    (ids) =>
      ids.map((id) => {
        const actor = game.actors.get(id);
        if (game.system.id !== "pf2e") return actor.toObject().system.currency.crown;
        return actor.items
          .filter((item) => item.isCoinage && item.unit === "gp")
          .reduce((sum, item) => sum + item.system.quantity, 0);
      }),
    ids,
  );
}

export async function sharedSystemQuote({ gm, open }) {
  const seed = await wallets(gm);
  const player = await open("Payer");
  const price = seed.pf2e ? ["Gold", 6] : ["Crown", 6.5];
  const form = await mixedQuote(gm, seed, "Shared lodging", [price]);
  await chooseRecipient(form, seed.ids[1], seed.payerId);
  await form.locator('[data-delivery="shared"]').click();
  await send({ gm, form });
  const inputs = root(player).locator("[data-share-amount]");
  await expect(inputs).toHaveCount(2);
  const first = seed.pf2e ? "3" : "3.5";
  await expect(inputs.first()).toHaveValue(first);
  await expect(inputs.last()).toHaveValue("3");
  await inputs.first().fill("1.234");
  await expect(inputs.first()).toHaveAttribute("aria-invalid", "true");
  await inputs.first().press("Escape");
  await expect(inputs.first()).toHaveValue(first);
  if (!seed.pf2e) await adjustFraction(player, inputs);
  expect(await funds(gm, seed.ids)).toEqual([9, 11]);
  await click(player, "approve");
  await expect(root(player)).toHaveAttribute("data-stage", "paid");
  expect(await funds(gm, seed.ids)).toEqual(seed.pf2e ? [6, 8] : [5.75, 7.75]);
  const [invoice] = await ledger(gm);
  expect(invoice.shared.movements.map((entry) => entry.allocations[0].amount)).toEqual([
    price[1] / 2,
    price[1] / 2,
  ]);
}
async function adjustFraction(player, inputs) {
  await inputs.last().fill("3.25");
  await inputs.last().press("Enter");
  await expect(root(player)).toHaveAttribute("data-revision", "1");
  await inputs.first().fill("3.26");
  await inputs.first().press("Enter");
  await expect(root(player)).toHaveAttribute("data-revision", "2");
  await expect(root(player)).toHaveAttribute("data-stage", "excess");
  await expect(inputs.last()).toHaveValue("3.25");
  await expect(root(player).locator('[data-shared-action="approve"]')).toBeDisabled();
  const slider = root(player).locator("[data-share-slider]").first();
  await expect(slider).toHaveAttribute("step", "1");
  await slider.press("ArrowRight");
  await expect(inputs.first()).toHaveValue("4");
  await slider.press("ArrowLeft");
  await expect(inputs.first()).toHaveValue("3");
  await expect(inputs.last()).toHaveValue("3.25");
  await inputs.first().fill("3.25");
  await inputs.first().press("Enter");
  await expect(root(player)).toHaveAttribute("data-stage", "approval");
  await expect(inputs.first()).toHaveValue("3.25");
}
