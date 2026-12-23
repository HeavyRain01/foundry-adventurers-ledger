import { test, expect } from "./world.js";
import { compose, seedActor, history, useOriginalCoins } from "./invoice.js";
import { chooseRecipient } from "./recipients.js";
import { openManager } from "./manager.js";

const root = (page) => page.locator("[data-shared-root]");
const click = (page, type) =>
  root(page)
    .locator('[data-shared-action="' + type + '"]')
    .click({ timeout: 15000 });
const accept = (page) =>
  page.locator('button[data-action="continue"]:enabled').click({ timeout: 15000 });
const ledger = (page) =>
  page.evaluate(() => game.modules.get("adventurers-ledger").api.listInvoices());
const balances = (gm) =>
  gm.evaluate(() =>
    game.actors
      .filter((actor) => ["Cora", "Elin"].includes(actor.name))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((actor) => actor.system.currency.gp),
  );

async function setup({ gm, open }, single = false) {
  const seed = await seedActor(gm);
  const owner = single ? seed.payerId : seed.bystanderId;
  const other = await gm.evaluate(
    async (userId) =>
      (
        await foundry.documents.Actor.create({
          name: "Elin",
          type: "character",
          ownership: { [userId]: 3 },
          system: { currency: { gp: 30 } },
        })
      ).id,
    owner,
  );
  const player = await open("Payer");
  const partner = single ? null : await open("Bystander");
  const form = await compose(gm, { ...seed, description: "Dinner at the Kingfisher", amount: 20 });
  await chooseRecipient(form, other, owner);
  await form.locator('[data-delivery="shared"]').click();
  return { gm, form, player, partner, seed, other };
}

export async function sendExact(flow) {
  await useOriginalCoins(flow.gm);
  await send(flow);
}

async function send({ gm, form }, scheduled = false) {
  if (scheduled) {
    await form.getByRole("radio", { name: "Schedule once" }).check();
    await form.locator("[data-clock]").fill("12:15");
  }
  await form.getByRole("button", { name: "Review transaction" }).click();
  const review = gm.locator(".invoices-review-page:visible");
  await review.locator("[data-player-alert] input[value=open]").check();
  await review
    .getByRole("button", { name: scheduled ? "Schedule delivery" : "Send shared quote" })
    .click();
  await expect(review).toBeHidden();
}

async function openHistory(gm) {
  const panel = await history(gm);
  await panel.locator("[data-history-open]").first().click({ timeout: 15000 });
  await panel.locator("[data-open-shared]").click();
  await expect(root(gm)).toHaveCount(1);
}

async function scheduled(flow) {
  const { gm } = flow;
  await send(flow, true);
  const app = await openManager(gm);
  await app.getByRole("button", { name: "Schedules", exact: true }).click();
  await app.locator("[data-schedule-open]").first().click({ timeout: 15000 });
  await expect(root(gm)).toHaveAttribute("data-stage", "scheduled");
  await root(gm).screenshot({ path: test.info().outputPath("schedule.png") });
}

export { setup, send, openHistory, scheduled, root, click, accept, ledger, balances };

export function createParty(gm, extra = []) {
  return gm.evaluate(async (guestsToAdd) => {
    const players = [
      ["Alice", "Mira", "RangerBow", "#45ad91"],
      ["Kai", "Tomas", "FighterShield", "#76b4ed"],
      ["Rowan", "Vera", "WizardTome", "#dc9567"],
      ["Sam", "Aldren", "PaladinHammer", "#a394e0"],
      ...guestsToAdd,
    ];
    const guests = [];
    for (const [name, character, portrait, color] of players) {
      const user = await foundry.documents.User.create({
        name,
        color,
        role: CONST.USER_ROLES.PLAYER,
      });
      const actor = await foundry.documents.Actor.create({
        name: character,
        type: "character",
        ownership: { [user.id]: 3 },
        img: "systems/dnd5e/tokens/heroes/" + portrait + ".webp",
      });
      guests.push({ actorId: actor.id, payerId: user.id });
    }
    return guests;
  }, extra);
}
