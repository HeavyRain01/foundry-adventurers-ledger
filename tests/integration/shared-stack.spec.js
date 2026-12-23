import { test, expect } from "./helpers/world.js";
import { root, setup, ledger, send, createParty } from "./helpers/shared-flow.js";
import { chooseRecipient } from "./helpers/recipients.js";
import {
  need,
  pass,
  roll,
  rapid,
  synced,
  finishRolls,
  checkCopies,
  checkWaitingForThird,
  reviewRings,
  settleStack,
} from "./helpers/shared-rolls.js";
import { capture } from "./helpers/shared-reports.js";
import { fillRewards } from "./helpers/rewards.js";

async function openStack(world, review = false) {
  const { gm } = world;
  const [late] = await createParty(gm);
  const flow = await setup(world);
  const { form } = flow;
  const uuid = await gm.evaluate(
    async () =>
      (
        await foundry.documents.Item.create({
          name: "Bonding ring",
          type: "loot",
          system: { quantity: 1 },
        })
      ).uuid,
  );
  await chooseRecipient(form, late.actorId, late.payerId);
  await form.locator("[data-catalog-prices] [data-currency-label=gp]").fill("");
  await fillRewards(form, [[{ uuid }, 3]]);
  if (review) await reviewRings(flow, late);
  else await send(flow);
  return flow;
}
const ring = (page, copy) => root(page).locator('[data-loot-copy="' + copy + '"]');
async function inviteThird(world, gm, player, partner) {
  const request = (page) => rapid(page, '[data-loot-choice="need"]');
  await Promise.all([player, partner].map(request));
  await synced([gm, player, partner], 6);
  await checkWaitingForThird(player);
  await capture(player, "wait-for-third");
  return world.open("Alice");
}

test("three rings accept rapid independent choices and out-of-order rolls by three players", async ({
  world,
}) => {
  test.setTimeout(180000);
  const { gm, player, partner } = await openStack(world);
  const third = await inviteThird(world, gm, player, partner);
  const pages = [player, partner, third];
  await capture(third, "stack-choices", 360);
  await rapid(third, '[data-loot-choice="need"]');
  await synced([gm, ...pages], 9);
  await capture(player, "all-ready");
  await capture(third, "third-roll", 360);
  await Promise.all([player, partner].map((page) => rapid(page, "[data-roll-loot]")));
  await synced([gm, ...pages], 15);
  await roll(ring(third, 3));
  await synced([gm, ...pages], 16);
  for (const copy of [1, 2])
    await expect(ring(third, copy).locator("[data-roll-loot]")).toBeEnabled();
  await capture(player, "one-rolled");
  const revision = await finishRolls(pages, gm, 16);
  const [{ shared }] = await ledger(gm);
  expect(shared.rolls[0].copy).toBe(3);
  await checkCopies(gm, shared);
  await expect(root(player).locator("[data-loot-distribution][data-winner]")).toHaveCount(3);
  await capture(player, "rings-won");
  await settleStack(gm, pages, revision);
});

test("three rings allow a contest while other copies still await Need or Pass", async ({
  world,
}) => {
  test.setTimeout(180000);
  const { gm, player, partner } = await openStack(world, true);
  const third = await world.open("Alice");
  const pages = [player, partner, third];
  await Promise.all([need(ring(player, 2)), need(ring(partner, 2)), pass(ring(third, 2))]);
  await synced([gm, ...pages], 3);
  await expect(ring(player, 1).locator("[data-loot-choice]")).toHaveCount(2);
  await expect(ring(third, 2).locator("[data-roll-loot]")).toHaveCount(0);
  await expect(root(player).locator("[data-party-feedback]")).toContainText(
    "Bonding ring 1, Bonding ring 3 · 1/3",
  );
  await capture(player, "mixed-ready");
  await checkRemainingCopies(gm, pages);
});

async function burst(panel, amounts) {
  await panel
    .locator("[data-share-amount]")
    .first()
    .evaluate((field, values) => {
      for (const value of values) {
        field.value = String(value);
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }, amounts);
  await expect(panel.locator("[data-share-amount]").first()).toHaveValue(String(amounts.at(-1)));
}
test("rapid share edits keep the latest amount for player and GM, including reverting to the starting amount", async ({
  world,
}) => {
  const flow = await setup(world);
  const { gm, player, partner, seed } = flow;
  await send(flow);
  await burst(root(player), [11, 12, 13, 14]);
  await expect(root(partner).locator("[data-share-amount]")).toHaveValue("10");
  await expect(root(player)).toHaveAttribute("data-revision", "2");
  await root(gm)
    .locator('[data-as-actor="' + seed.actorId + '"]')
    .check();
  await burst(root(gm), [10, 12, 13, 14]);
  await expect(root(player)).toHaveAttribute("data-revision", "4");
  await expect(root(player).locator("[data-share-amount]")).toHaveValue("14");
  await expect(root(partner).locator("[data-share-amount]")).toHaveValue("10");
  const [{ shared }] = await ledger(gm);
  expect(shared.shares.find((row) => row.actorId === seed.actorId).amounts[0]).toBe(1400);
});

async function withoutRates(gm) {
  await gm.evaluate(async () => {
    const current = game.settings.get("adventurers-ledger", "paymentCurrencies");
    const gp = JSON.stringify(["actor", "system.currency.gp", null, null]);
    await game.settings.set("adventurers-ledger", "paymentCurrencies", {
      ...current,
      reporting: { reference: gp, display: gp, rates: { [gp]: "1" } },
    });
  });
}

async function sendExchange(world) {
  await withoutRates(world.gm);
  const flow = await setup(world);
  const { gm, form, other } = flow;
  await gm.evaluate(
    (id) => game.actors.get(id).update({ "system.currency.gp": 0, "system.currency.sp": 8 }),
    other,
  );
  await form.locator("[data-catalog-prices] [data-currency-label=sp]").fill("8");
  await fillRewards(form, [
    ["gp", 10],
    ["sp", 4],
  ]);
  await send(flow);
  return flow;
}

test("missing tenders stay at zero after edits and missing rates never duplicate rows", async ({
  world,
}) => {
  const { gm, player, partner } = await sendExchange(world);
  const fields = root(player).locator("[data-share-amount]");
  await expect(fields.first()).toHaveValue("20");
  await expect(fields.last()).toHaveValue("0");
  await expect(root(partner).locator("[data-share-amount]").first()).toHaveValue("0");
  await capture(player, "gold-only");
  await root(player).locator("[data-share-slider]").first().press("Home");
  await expect(root(partner)).toHaveAttribute("data-stage", "contributions");
  await expect(root(partner).locator("[data-share-amount]").first()).toHaveValue("0");
  await root(player).locator("[data-share-slider]").first().press("End");
  await expect(root(partner)).toHaveAttribute("data-stage", "approval");
  await root(partner).locator('nav [data-party-step="review"]').click();
  await expect(root(partner).locator("thead [data-party-line]")).toHaveCount(4);
  await expect(root(partner).locator("tfoot td[data-subtotal]")).toHaveCount(0);
  await capture(partner, "no-rates", 360);
  await checkExchange(gm);
});
async function checkExchange(gm) {
  const [{ shared }] = await ledger(gm);
  expect(shared.shares.map((row) => row.amounts)).toEqual(
    expect.arrayContaining([
      [20, 0, 5, 2],
      [0, 8, 5, 2],
    ]),
  );
}

async function checkRemainingCopies(gm, pages) {
  const [player, , third] = pages;
  let revision = await finishRolls(pages, gm, 3);
  for (const copy of [1, 3]) {
    await Promise.all(pages.map((page) => pass(ring(page, copy))));
    revision += 3;
    await synced([gm, ...pages], revision);
  }
  await expect(root(gm)).toHaveAttribute("data-stage", "approval");
  await need(ring(player, 3));
  await synced([gm, ...pages], ++revision);
  await expect(ring(player, 1)).toContainText("Unclaimed");
  await expect(ring(player, 3)).toContainText("Claimed by Cora");
  await capture(player, "unclaimed", 360);
  await need(ring(third, 1));
  await synced([gm, ...pages], ++revision);
  await expect(root(gm)).toHaveAttribute("data-stage", "approval");
  await settleStack(gm, pages, revision);
}
