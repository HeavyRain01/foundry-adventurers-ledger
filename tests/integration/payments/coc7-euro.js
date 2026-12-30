import { expect } from "../helpers/world.js";
import { openCurrencies } from "../helpers/manager.js";

export const cents = [1, 2, 5, 10, 20, 50];

export async function investigators(gm, wallets) {
  return gm.evaluate(async (wallets) => {
    const payer = game.users.find((user) => user.name === "Payer");
    const ids = [];

    for (const [index, [cash, assets]] of wallets.entries()) {
      const actor = await foundry.documents.Actor.create({
        name: ["Ada", "Henry"][index],
        type: "character",
        ownership: { [payer.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
        system: {
          flags: { manualCredit: true },
          monetary: { symbol: "€", cash, assets },
        },
      });

      ids.push(actor.id);
    }

    return { payerId: payer.id, actorId: ids[0], ids };
  }, wallets);
}

export function balances(gm, seed) {
  return gm.evaluate(
    (ids) =>
      ids.map((id) => {
        const { cash, assets } = game.actors.get(id).toObject().system.monetary;

        return [cash, assets];
      }),
    seed.ids,
  );
}

async function fractionalEuro(pane) {
  await pane.locator("[name=fractional]").check();
  for (const valueInCents of cents) {
    await pane.locator("[data-add-piece]").click();

    const row = pane.locator("[data-piece]").last();

    await row.locator("[name=pieceName]").fill(valueInCents + " cent");
    await row.locator("[name=pieceValue]").fill(String(valueInCents / 100));
  }
  await expect(pane.locator("[data-pieces] output")).toHaveText("Minimum 0.01");
}

export async function addCurrency(pane, label, field) {
  await pane.getByRole("button", { name: "New Currency" }).click();
  await pane.getByLabel("Display label").fill(label);
  await pane.getByLabel("Actor field path").fill("system.monetary." + field);
  if (label === "Euro") await fractionalEuro(pane);
  await pane.getByRole("button", { name: "Save changes" }).click();
  await expect(pane.getByRole("button", { name: "Edit " + label })).toBeVisible();
}

// Use manual cash and a separate pool of whole test tokens in this disposable
// world's assets field. No CoC7 preset or real-world exchange rate is needed.
export async function configureEuro(gm, { conversions = true, change = true, rate = "2" } = {}) {
  const pane = await openCurrencies(gm);

  await expect(pane.locator("[data-currency-row]")).toHaveCount(0);
  await addCurrency(pane, "Euro", "cash");
  await addCurrency(pane, "Token", "assets");
  await pane.locator('[data-currency="reporting"]').click();
  await expect(pane.locator("[name=reference] option:checked")).toHaveText("Euro");
  await pane.locator("[data-rate]").fill(rate);
  await pane.locator("[name=conversions]").check();
  await pane.locator("[name=allowChange]").setChecked(change);
  await pane.locator("[name=conversions]").setChecked(conversions);
  await pane.locator("button[type=submit]").click();
  await expect(pane.locator("[data-show-currency]:checked")).toHaveCount(2);

  return pane;
}
