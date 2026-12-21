import { test, expect } from "./helpers/world.js";
import { setup, send, openHistory, root, click, ledger, balances } from "./helpers/shared-flow.js";
import { capture, inspectProxy } from "./helpers/shared-reports.js";
import { fillRewards } from "./helpers/rewards.js";

const field = (page, index = 0) => root(page).locator('[data-share-amount="' + index + '"]');
const slider = (page) => root(page).locator("[data-share-slider]");
const stage = (page, value) => expect(root(page)).toHaveAttribute("data-stage", value);
const button = (page, action) => root(page).locator('[data-shared-action="' + action + '"]');
const revision = (page, value) =>
  expect(root(page)).toHaveAttribute("data-revision", String(value));

async function drag(player, partner) {
  await field(partner).fill("12");
  const box = await slider(player).boundingBox();
  const y = box.y + box.height / 2;
  await player.mouse.move(box.x + box.width / 2, y);
  await player.mouse.down();
  await player.mouse.move(box.x + box.width * 0.75 - 5, y, { steps: 10 });
  await expect(field(player)).toHaveValue("15");
  await expect(root(player).locator("[data-party-percent]")).toHaveText("75%");
  await expect(root(player).locator("[data-shared-actor] strong")).toHaveText("5");
  await expect(field(partner)).toHaveValue("12");
  await player.mouse.up();
  await expect(field(partner)).toHaveValue("5");
  await revision(player, 1);
  await expect(root(partner).locator("[data-shared-error]")).toContainText("split changed");
}

test("drag previews locally, keyboard commits once and insufficient funds can recover", async ({
  world,
}) => {
  const flow = await setup(world);
  const { gm, player, partner, seed } = flow;
  await gm.evaluate((id) => game.actors.get(id).update({ "system.currency.gp": 16 }), seed.actorId);
  await send(flow);
  await expect(field(player)).toHaveValue("10");
  await capture(player, "dinner");
  await drag(player, partner);
  await slider(player).press("ArrowRight");
  await expect(field(partner)).toHaveValue("4");
  await revision(player, 2);
  await expect(slider(player)).toBeFocused();
  await field(player).fill("18");
  await expect(field(player)).toHaveAttribute("aria-invalid", "true");
  await expect(button(player, "approve")).toBeDisabled();
  await field(player).press("Enter");
  await capture(player, "short", 360);
  await expect(field(partner)).toHaveValue("4");
  await field(player).press("Escape");
  await expect(field(player)).toHaveValue("16");
  await expect(field(player)).toBeFocused();
  await field(player).fill("7");
  await field(player).press("Tab");
  await expect(field(partner)).toHaveValue("13");
  await revision(player, 3);
  expect(await balances(gm)).toEqual([16, 30]);
});

test("GM reviews a named offline vote, cancels and withdraws without moving money", async ({
  world,
}) => {
  const flow = await setup(world);
  const { gm, player, partner, seed } = flow;
  await send(flow);
  await stage(partner, "approval");
  await partner.close();
  await openHistory(gm);
  await root(gm).locator('[data-shared-action="proxy"]').filter({ hasText: "Bystander" }).click();
  await click(gm, "approveFor");
  await expect(root(player)).toContainText("1 of 2");
  expect((await ledger(gm))[0].shared.proxies[0].recipientId).toBe(seed.bystanderId);
  await click(gm, "withdrawFor");
  await expect(root(player)).toHaveAttribute("data-revision", "2");
  expect(await balances(gm)).toEqual([20, 30]);
  await click(player, "approve");
  await expect(root(gm)).toContainText("1 of 2");
  await inspectProxy(gm);
  await click(gm, "approveFor");
  await stage(player, "paid");
  expect(await balances(gm)).toEqual([10, 20]);
});

async function exchange(flow) {
  const { form, seed, other, gm } = flow;
  const uuid = await gm.evaluate(
    async (ids) => {
      for (const id of ids) await game.actors.get(id).update({ "system.currency.sp": 20 });
      return (
        await foundry.documents.Item.create({
          name: "Jade ring",
          type: "loot",
          system: { quantity: 1 },
        })
      ).uuid;
    },
    [seed.actorId, other],
  );
  await form.locator('[data-catalog-prices] [data-currency-label="sp"]').fill("10");
  await fillRewards(form, [
    ["gp", 8],
    ["sp", 4],
    [{ uuid }, 1],
  ]);
  await send(flow);
}

async function step(page, key) {
  await root(page)
    .locator('footer [data-party-step="' + key + '"]')
    .click();
  await expect(root(page)).toHaveAttribute("data-step", key);
}

async function manualSplit(player, partner) {
  await expect(field(player)).toHaveValue("10");
  await expect(field(player, 1)).toHaveValue("5");
  await field(player).fill("13");
  await expect(slider(player)).toHaveAttribute("data-custom", "");
  await field(player).press("Enter");
  await expect(field(partner)).toHaveValue("7");
  await expect(field(partner, 1)).toHaveValue("5");
  await revision(player, 1);
  await capture(player, "manual-price");
  await slider(player).press("Home");
  await expect(field(partner, 1)).toHaveValue("10");
  await revision(player, 2);
  await field(player).fill("12");
  await field(player).press("Enter");
  await expect(field(partner)).toHaveValue("8");
  await revision(player, 3);
  await step(player, "rewards");
  await step(partner, "rewards");
  await field(player, 2).fill("3");
  await field(player, 2).press("Enter");
  await expect(field(partner, 2)).toHaveValue("5");
  await revision(player, 4);
  await expect(field(player, 3)).toHaveValue("2");
}

async function reviewExchange(player, partner) {
  await expect(root(player).locator('footer [data-party-step="review"]')).toBeDisabled();
  await root(player).locator('[data-loot-choice="need"]').click();
  await expect(root(partner)).toHaveAttribute("data-revision", "5");
  await root(partner).locator('[data-loot-choice="pass"]').click();
  await stage(partner, "approval");
  await stage(player, "approval");
  await capture(player, "manual-rewards", 360);
  await step(player, "review");
  await step(partner, "review");
  await expect(root(player).locator("thead [data-shared-actor]")).toHaveCount(2);
  await expect(root(player).locator("[data-party-line]")).toHaveCount(5);
  await expect(root(player).locator("tfoot tr")).toHaveCount(2);
  await expect(field(player)).toHaveCount(0);
  await capture(player, "review", 594);
  await capture(player, "review-narrow", 360);
  await click(player, "approve");
  await expect(root(partner)).toContainText("1 of 2");
  await click(partner, "approve");
  await stage(player, "paid");
}

test("manual amounts and proportional slider share a mixed invoice, including a unique reward", async ({
  world,
}) => {
  test.setTimeout(150000);
  const flow = await setup(world);
  const { gm, player, partner, seed, other } = flow;
  await exchange(flow);
  await manualSplit(player, partner);
  expect(await balances(gm)).toEqual([20, 30]);
  await reviewExchange(player, partner);
  await stage(partner, "paid");
  expect(await balances(gm)).toEqual([11, 27]);
  const result = await gm.evaluate(
    (ids) =>
      ids.map((id) => {
        const actor = game.actors.get(id);
        return [
          actor.system.currency.sp,
          actor.items.filter((item) => item.name === "Jade ring").length,
        ];
      }),
    [seed.actorId, other],
  );
  expect(result).toEqual([
    [22, 1],
    [12, 0],
  ]);
});
