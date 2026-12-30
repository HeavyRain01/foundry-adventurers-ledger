import { useOriginalCoins } from "../helpers/invoice.js";
import { expect } from "../helpers/world.js";
import { catalog, expressDelivery, silverDisplay } from "../helpers/shared-guild.js";
import { capture } from "../helpers/shared-reports.js";
import { openServiceComposer, selectEntry } from "../helpers/catalog.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { openManager, closeLedger } from "../helpers/manager.js";
import { root, send, click, ledger } from "../helpers/shared-flow.js";

async function roster(gm) {
  return gm.evaluate(async () => {
    const people = ["Elin", "Mira", "Aldren", "Vera", "Tomas"];
    const images = ["BardLute", "RangerBow", "PaladinHammer", "WizardTome", "FighterShield"];
    const guests = [];
    for (const [index, name] of people.entries()) {
      const owner = index === 0 || index === 2 ? "Payer" : "Bystander";
      const payerId = game.users.find((user) => user.name === owner).id;
      const actor = await foundry.documents.Actor.create({
        name,
        type: "character",
        img: "systems/dnd5e/tokens/heroes/" + images[index] + ".webp",
        system: { currency: { gp: 15, sp: 10 } },
        ownership: { [payerId]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
      });
      guests.push({ actorId: actor.id, payerId });
    }
    return guests;
  });
}

async function prepare(gm, actors) {
  const [elin, mira] = actors;
  await silverDisplay(gm);
  const issued = await catalog(gm, elin.actorId, mira.actorId);
  await expressDelivery(gm, issued);
  await gm.evaluate((id) => game.actors.get(id).update({ "system.currency.gp": 4 }), elin.actorId);
  const form = await openServiceComposer(await openManager(gm), elin.actorId, issued.name);
  await selectEntry(form, "Place", "Courier Guild Hall");
  await selectEntry(form, "Variant", /^Express delivery/);
  for (const row of actors.slice(1)) await chooseRecipient(form, row.actorId, row.payerId);
  await form.locator('[data-delivery="shared"]').click();
  await useOriginalCoins(gm);
  await send({ gm, form });
}

async function respond(players, actor, selector, revision) {
  const owner = players.get(actor.payerId);
  const card = root(owner).locator('[data-share-owner="' + actor.actorId + '"]');
  await card.locator(selector).click();
  for (const page of players.values())
    await expect(root(page)).toHaveAttribute("data-revision", String(revision));
}

async function settle([player, partner], actors) {
  const [elin, mira] = actors;
  const players = new Map([
    [elin.payerId, player],
    [mira.payerId, partner],
  ]);
  const add = '[data-item-change="1"]';
  await respond(players, elin, add, 1);
  await respond(players, mira, add, 2);
  await respond(players, mira, add, 3);
  for (const page of players.values())
    await root(page).locator('nav [data-party-step="rewards"]').click();
  await expect(root(player).locator(".invoices-invoice-references")).toContainText(
    "Express delivery",
  );
  await capture(player, "variant-rewards");
  for (const [i, row] of actors.entries()) {
    const choice = i === 2 ? "need" : "pass";
    await respond(players, row, '[data-loot-choice="' + choice + '"]', i + 4);
  }
  for (const page of players.values())
    await root(page).locator('nav [data-party-step="review"]').click();
  await click(player, "approve");
  await expect(root(partner)).toHaveAttribute("data-revision", "9");
  await click(partner, "approve");
}

async function inventory(gm, actors) {
  return gm.evaluate(
    (guests) =>
      guests.map(({ actorId }) => {
        const actor = game.actors.get(actorId);
        const { gp, sp, cp } = actor.system.currency;
        const items = (name) =>
          actor.items
            .filter((item) => item.name === name)
            .reduce((sum, item) => sum + item.system.quantity, 0);
        return [gp, sp, cp, items("Courier seals"), items("Sealed receipt")];
      }),
    actors,
  );
}

export async function mixedDelivery({ gm, open }) {
  const actors = await roster(gm);
  const player = await open("Payer");
  const partner = await open("Bystander");
  await prepare(gm, actors);
  await settle([player, partner], actors);
  for (const page of [gm, player, partner]) {
    const invoice = root(page);
    await expect(invoice).toHaveAttribute("data-stage", "paid", { timeout: 45000 });
    await invoice.locator("[data-party-done]").click();
    await expect(invoice).toBeHidden();
  }
  await closeLedger(gm);
  const [record] = await ledger(gm);
  expect(record.shared.shares).toHaveLength(5);
  expect(await inventory(gm, actors)).toEqual([
    [0, 10, 8, 0, 0],
    [6, 10, 8, 0, 0],
    [6, 10, 8, 0, 1],
    [6, 10, 8, 0, 0],
    [6, 10, 8, 0, 0],
  ]);
  return { gm, player, actors };
}
