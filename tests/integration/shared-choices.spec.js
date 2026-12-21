import { test, expect } from "./helpers/world.js";
import { root, setup, send, createParty } from "./helpers/shared-flow.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { capture } from "./helpers/shared-reports.js";
import { fillRewards } from "./helpers/rewards.js";
import { need, pass, roll, synced } from "./helpers/shared-rolls.js";
import { checkResetChat } from "./helpers/shared-reset-chat.js";

async function quote(world) {
  const [third] = await createParty(world.gm);
  const flow = await setup(world);
  const { gm, form, other, player, partner } = flow;
  const guest = await world.open("Alice");
  const rewards = await gm.evaluate(async (id) => {
    await game.actors.get(id).update({ "system.currency.gp": 0 });
    const items = await foundry.documents.Item.createDocuments(
      ["Bonding ring", "Guild seal"].map((name) => ({
        name,
        type: "loot",
        system: { quantity: 1 },
      })),
    );
    return items.map(({ uuid }) => ({ uuid }));
  }, other);
  await chooseRecipient(form, third.actorId, third.payerId);
  await fillRewards(form, [
    ["gp", 3],
    [rewards[0], 2],
    [rewards[1], 1],
  ]);
  await send(flow);
  return [player, partner, guest];
}

async function checkWallet([player, partner, guest]) {
  const slider = "[data-share-slider]";
  await expect(root(player).locator(slider)).toBeEnabled();
  await expect(root(partner).locator(slider)).toBeDisabled();
  await expect(root(partner).locator("[data-share-amount]")).toBeEnabled();
  await capture(partner, "empty-wallet");
  await capture(partner, "empty-wallet-narrow", 360);
  for (const page of [player, partner, guest]) {
    await root(page).locator('nav [data-party-step="rewards"]').click();
    await expect(root(page).locator(slider)).toBeEnabled();
  }
}

const single = (page) => root(page).locator("[data-loot-item]:not([data-loot-copy])");

async function startContest(pages) {
  const [player, partner, guest] = pages;
  await expect(root(player).locator("[data-loot-item]")).toHaveCount(3);
  await expect(single(player)).not.toContainText("Copy");
  await capture(player, "mixed-items");
  await pass(single(player));
  await synced(pages, 1);
  await need(single(partner));
  await synced(pages, 2);
  await need(single(guest));
  await synced(pages, 3);
}

test("single items and copies share choices until a score arrives, even for an empty wallet", async ({
  world,
}) => {
  test.setTimeout(150000);
  const pages = await quote(world);
  await checkWallet(pages);
  await startContest(pages);
  const [player, partner] = pages;
  await expect(single(player).locator('[data-loot-choice="pass"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await need(single(player));
  await synced(pages, 4);
  await expect(single(player).locator("[data-roll-loot]")).toBeVisible();
  await capture(player, "changed-pass", 360);
  const controls = single(player).locator("button");
  const rows = await controls.evaluateAll((buttons) => buttons.map((button) => button.offsetTop));
  expect(new Set(rows).size).toBe(1);
  await pass(single(player));
  await synced(pages, 5);
  await roll(single(partner));
  await synced(pages, 6);
  await expect(single(player).locator("[data-loot-choice]")).toHaveCount(0);
  await expect(root(player).locator("[data-loot-copy] [data-loot-choice]")).toHaveCount(4);
  await resetSingle(world, pages);
});

async function resetSingle(world, pages) {
  const gm = root(world.gm);
  await gm.locator("[data-reset-roll]").click();
  await expect(gm.locator("[data-reset-confirm]")).toContainText("Reset Guild seal?");
  await gm.locator('[data-shared-action="resetLoot"]').click();
  await synced([world.gm, ...pages], 7);
  for (const page of pages) {
    await expect(single(page)).toContainText("0 of 3 answered");
    await expect(single(page).locator("[data-loot-choice]")).toHaveCount(2);
  }
  await expect(gm.locator("[data-loot-reset-log] strong")).toHaveCount(1);
  await expect(gm.locator("[data-loot-reset-log] .fa-crown")).toHaveCount(0);
  await checkResetChat(world.gm, pages, "Guild seal");
}
