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
    [rewards[0], 4],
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
  await expect(root(player).locator("[data-loot-item]")).toHaveCount(5);
  await expect(single(player)).not.toContainText("Copy");
  const hint = root(player).locator("[data-party-feedback]");
  const mine = hint.locator("[data-pending-actor]");
  await expect(mine).toHaveCount(1);
  await expect(mine).toContainText("Cora");
  await expect(mine).toContainText("No choices yet · 0/5");
  await expect(hint).not.toContainText("Bonding ring");
  await expect(hint).toContainText("Bystander 0/5");
  await expect(hint).toContainText("Alice 0/5");
  await capture(player, "mixed-items");
  await pass(single(player));
  await synced(pages, 1);
  await expect(mine).toContainText("Bonding ring 1, Bonding ring 2 and 2 more · 1/5");
  await expect(hint).not.toContainText("Guild seal");
  await expect(root(guest).locator("[data-party-feedback]")).toContainText("Payer 1/5");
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
  await checkPendingRoll(world, pages);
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

test("Players can answer all editable items in one revision and change a single exception", async ({
  world,
}) => {
  test.setTimeout(150000);
  const pages = await quote(world);
  await checkWallet(pages);
  const [player, partner] = pages;
  const needAll = root(player).locator('[data-loot-all="need"]');
  const passAll = root(player).locator('[data-loot-all="pass"]');
  await needAll.press("Enter");
  await synced(pages, 1);
  await expect(needAll).toBeDisabled();
  await expect(root(player).locator('[data-loot-choice="need"][aria-pressed=true]')).toHaveCount(5);
  await expect(root(partner).locator("[data-loot-choice][aria-pressed=true]")).toHaveCount(0);
  await passAll.click();
  await synced(pages, 2);
  await expect(passAll).toBeDisabled();
  await expect(root(player).locator('[data-loot-choice="pass"][aria-pressed=true]')).toHaveCount(5);
  await need(single(player));
  await synced(pages, 3);
  await expect(passAll).toBeEnabled();
  await expect(needAll).toBeEnabled();
  await checkException(pages);
});

async function checkPendingRoll(world, pages) {
  const [player] = pages;
  const pending = root(player)
    .locator("[data-party-feedback] li")
    .filter({ hasText: "Roll 1d100" });
  await expect(pending).toContainText("Alice 0/1");
  await expect(pending).not.toContainText("Bystander");
  await expect(pending).not.toContainText("Guild seal");
  await expect(
    root(pages[2]).locator("[data-pending-actor]").filter({ hasText: "Roll 1d100" }),
  ).toContainText("Guild seal · 0/1");
  await expect(single(player).locator("[data-loot-choice]")).toHaveCount(0);
  await expect(root(player).locator("[data-loot-copy] [data-loot-choice]")).toHaveCount(8);
  await resetSingle(world, pages);
}

async function checkException(pages) {
  const [player, partner, guest] = pages;
  await Promise.all(
    [partner, guest].map((page) => root(page).locator('[data-loot-all="pass"]').click()),
  );
  await synced(pages, 5);
  await expect(single(player).locator('[data-loot-choice="need"]')).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(root(player).locator('[data-loot-choice="pass"][aria-pressed=true]')).toHaveCount(4);
  await expect(root(player).locator("[data-roll-loot]")).toHaveCount(0);
}
