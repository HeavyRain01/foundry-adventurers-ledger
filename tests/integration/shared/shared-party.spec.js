import { useOriginalCoins } from "../helpers/invoice.js";
import { test, expect } from "../helpers/world.js";
import { capture } from "../helpers/shared-reports.js";
import { fillRewards } from "../helpers/rewards.js";
import { dropPriceItem } from "../helpers/payment.js";
import { compose } from "../helpers/invoice.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { root, send, click, ledger } from "../helpers/shared-flow.js";

async function dinnerParty(gm) {
  return gm.evaluate(async () => {
    const payer = game.users.find((user) => user.name === "Payer");
    const partner = game.users.find((user) => user.name === "Bystander");
    const portraits = ["RangerBow", "PaladinHammer", "WizardTome", "FighterShield", "RangerBow"];
    const guests = [];
    for (const [name, weight, owner] of [
      ["Mira", 5, payer],
      ["Aldren", 1, partner],
      ["Vera", 2, payer],
      ["Tomas", 0, payer],
      ["Elin", 2, partner],
    ]) {
      const actor = await foundry.documents.Actor.create({
        name,
        img: "systems/dnd5e/tokens/heroes/" + portraits[guests.length] + ".webp",
        type: "character",
        system: { currency: { gp: 60 } },
        ownership: { [owner.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
      });
      guests.push({ actorId: actor.id, payerId: owner.id, weight });
    }
    return guests;
  });
}

async function shareDinner(gm, guests) {
  const form = await compose(gm, {
    ...guests[0],
    description: "Dinner at the Kingfisher",
    amount: 100,
  });
  for (const guest of guests.slice(1)) await chooseRecipient(form, guest.actorId, guest.payerId);
  await form.locator('[data-delivery="shared"]').click();
  await useOriginalCoins(gm);
  await send({ gm, form });
}

async function adjustGuests(guests, player, partner) {
  for (const index of [3, 1, 2, 0]) {
    const { actorId, payerId, weight } = guests[index];
    const page = guests[0].payerId === payerId ? player : partner;
    const owner = root(page).locator('[data-share-owner="' + actorId + '"]');
    const revision = Number(await root(page).getAttribute("data-revision"));
    const input = owner.locator("[data-share-amount]");
    if (Number(await input.inputValue()) === weight * 10) continue;
    await input.fill(String(weight * 10));
    await input.press("Enter");
    for (const viewer of [player, partner])
      await expect(root(viewer)).toHaveAttribute("data-revision", String(revision + 1));
  }
}

test("five Actors share a single 100 gp dinner with one zero share, two voters and four debits", async ({
  world,
}) => {
  test.setTimeout(120000);
  const { gm, open } = world;
  const guests = await dinnerParty(gm);
  const player = await open("Payer");
  const partner = await open("Bystander");
  await partner.setViewportSize({ width: 1440, height: 1450 });
  await shareDinner(gm, guests);
  await expect(root(partner).locator("tbody [data-shared-actor]")).toHaveCount(5);
  await expect(root(partner).locator("tbody [data-own]").first()).toBeVisible();
  await expect(root(partner).locator("tfoot td")).toHaveText("100");
  await root(partner)
    .locator("xpath=ancestor::*[@data-manager-panel][1]")
    .screenshot({ path: test.info().outputPath("five-guests.png") });
  await adjustGuests(guests, player, partner);
  await click(partner, "approve");
  await expect(root(player)).toContainText("1 of 2");
  await click(player, "approve");
  await expect(root(player)).toHaveAttribute("data-stage", "paid");
  await checkDinner(gm, guests);
});

async function checkDinner(gm, guests) {
  const amounts = await gm.evaluate(
    (rows) => rows.map(({ actorId }) => game.actors.get(actorId).system.currency.gp),
    guests,
  );
  expect(amounts).toEqual([10, 50, 40, 60, 40]);
  const records = await ledger(gm);
  expect(records).toHaveLength(1);
  expect(records[0].shared.movements).toHaveLength(4);
  expect(records[0].shared.votes).toHaveLength(2);
}

async function giveSeal(gm, id) {
  return gm.evaluate(async (actorId) => {
    const item = await foundry.documents.Item.create({
      name: "Courier seal",
      type: "loot",
      system: { quantity: 1 },
      ownership: { default: 2 },
    });
    await game.actors.get(actorId).createEmbeddedDocuments("Item", [
      {
        name: item.name,
        type: "loot",
        system: { quantity: 1 },
        flags: { core: { sourceId: item.uuid } },
      },
    ]);
    return item.uuid;
  }, id);
}

async function sealParty({ gm, open }, mixed) {
  const guests = await dinnerParty(gm);
  const player = await open("Payer");
  const partner = await open("Bystander");
  const id = guests[0].actorId;
  const uuid = await giveSeal(gm, id);
  const form = await compose(gm, {
    ...guests[0],
    description: "Guild courier delivery",
    amount: mixed ? 40 : undefined,
  });
  for (const guest of guests.slice(1)) await chooseRecipient(form, guest.actorId, guest.payerId);
  await form.locator('[data-delivery="shared"]').click();
  await useOriginalCoins(gm);
  await dropPriceItem(form, uuid);
  if (mixed)
    await fillRewards(form, [
      ["sp", 20],
      ["cp", 40],
    ]);
  await send({ gm, form }, mixed);
  if (mixed) await gm.evaluate(() => game.time.advance(172800));
  await expect(root(player)).toHaveAttribute("data-stage", "contributions");
  return { player, partner };
}

test("item-only toll checks stock, exact totals and release at 360 px", async ({ world }) => {
  const { player, partner } = await sealParty(world, false);
  await expect(root(partner).locator("[data-share-slider]")).toHaveCount(0);
  await expect(root(partner).locator("[data-item-change]:enabled")).toHaveCount(0);
  await expect(root(partner).locator("tfoot td").last()).toHaveText("0/1");
  await root(player).locator('[data-item-change="1"]:enabled').click();
  await expect(root(partner).locator("tfoot td").last()).toHaveText("1");
  await capture(partner, "toll", 360);
  await expect(root(partner).locator('[data-shared-action="approve"]')).toBeEnabled();
  await root(player).locator('[data-item-change="-1"]:enabled').click();
  await expect(root(partner).locator("tfoot td").last()).toHaveText("0/1");
});

test("scheduled exchange keeps five actor rows, charge items and separate coin totals at 360 px", async ({
  world,
}) => {
  const { player, partner } = await sealParty(world, true);
  const price = root(partner).locator('nav [data-party-step="price"]');
  await expect(price).toHaveAttribute("data-incomplete", "");
  await root(partner).locator('nav [data-party-step="review"]').click();
  await expect(price).toHaveAttribute("data-incomplete", "");
  await expect(price).not.toHaveAttribute("data-complete", "");
  await expect(root(partner).locator('[data-shared-action="approve"]')).toBeDisabled();
  await price.click();
  await expect(root(partner).locator('footer [data-party-step="rewards"]')).toBeEnabled();
  await root(player).locator('[data-item-change="1"]:enabled').click();
  await root(partner).locator('footer [data-party-step="rewards"]').click();
  await root(partner).locator('footer [data-party-step="review"]').click();
  const review = root(partner);
  await expect(review.locator("tbody [data-shared-actor]")).toHaveCount(5);
  await expect(review.locator("tfoot tr")).toHaveCount(1);
  await expect(review.locator("tfoot td").first()).toHaveText("40");
  await expect(review.locator("tfoot tr").last().locator("td").last()).toHaveText("2.4");
  await capture(partner, "guild-review");
  await capture(partner, "guild-narrow", 360);
  await expect(review.locator(".invoices-party-invoice__header nav [aria-current]")).toHaveText(
    /Review/,
  );
  const back = await review.locator('footer [data-party-step="rewards"]').boundingBox();
  const approve = await review.locator('[data-shared-action="approve"]').boundingBox();
  expect(approve.y).toBeCloseTo(back.y, 0);
  await openReviewItem(review, partner);
});

async function openReviewItem(review, partner) {
  const source = review.locator("thead [data-invoice-source] a");
  await expect(source).toBeVisible();
  await source.click();
  const sheet = partner.locator(".application.sheet.item").last();
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Close Window" }).click();
  await expect(source).toBeFocused();
}
