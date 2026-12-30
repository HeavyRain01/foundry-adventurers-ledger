import { test, expect } from "../helpers/world.js";
import { setup, sendExact, root, click, ledger, balances } from "../helpers/shared-flow.js";
import { openHistory } from "../helpers/shared-flow.js";
import { capture, inspectProxy } from "../helpers/shared-reports.js";
import { fillRewards } from "../helpers/rewards.js";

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
  await player.mouse.move(box.x + (box.width - 20) * (15 / 16) + 10, y, { steps: 10 });
  await expect(field(player)).toHaveValue("15");
  await expect(root(player).locator("[data-party-percent]")).toHaveText("75%");
  const other = root(player).locator("tbody [data-shared-actor]:not([data-own]) td");
  await expect(other).toHaveText("10");
  await expect(field(partner)).toHaveValue("12");
  await player.mouse.up();
  await revision(partner, 1);
  await stage(partner, "approval");
  await expect(root(partner).locator("[data-tip-value]")).toContainText("5");
  await expect(field(partner)).toHaveValue("10");
  await revision(player, 1);
  await expect(root(partner).locator("[data-shared-error]")).toContainText("split changed");
}

test("drag and keyboard edits stay local until committed", async ({ world }) => {
  const flow = await setup(world);
  const { gm, player, partner, seed } = flow;
  await gm.evaluate((id) => game.actors.get(id).update({ "system.currency.gp": 16 }), seed.actorId);
  await sendExact(flow);
  await expect(field(player)).toHaveValue("10");
  await capture(player, "dinner");
  await drag(player, partner);
  await slider(player).press("ArrowRight");
  await revision(player, 2);
  await expect(slider(player)).toBeFocused();
  await field(player).fill("18");
  await expect(field(player)).toHaveAttribute("aria-invalid", "true");
  await expect(button(player, "approve")).toBeDisabled();
  await field(player).press("Enter");
  await capture(player, "short", 360);
  await field(player).press("Escape");
  await expect(field(player)).toHaveValue("16");
  await expect(field(player)).toBeFocused();
  await field(player).fill("7");
  await field(player).press("Tab");
  await stage(partner, "contributions");
  await expect(field(partner)).toHaveValue("10");
  await revision(player, 3);
  expect(await balances(gm)).toEqual([16, 30]);
});

test("GM reviews and withdraws an offline vote", async ({ world }) => {
  const flow = await setup(world);
  const { gm, player, partner, seed } = flow;
  await sendExact(flow);
  await stage(partner, "approval");
  await partner.close();
  await openHistory(gm);
  await root(gm).locator("[data-approvals]").click();
  await root(gm).locator('[data-shared-action="proxy"]').filter({ hasText: "Bystander" }).click();
  await click(gm, "approveFor");
  await expect(root(player)).toContainText("1 of 2");
  expect((await ledger(gm))[0].shared.proxies[0].recipientId).toBe(seed.bystanderId);
  await root(gm).locator("[data-approvals]").click();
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
  await sendExact(flow);
}

async function step(page, key) {
  await root(page).locator(`footer [data-party-step="${key}"]`).click();
  await expect(root(page)).toHaveAttribute("data-step", key);
}

async function commitAmount(page, index, value, next) {
  await field(page, index).fill(value);
  await field(page, index).press("Enter");
  await revision(page, next);
}

async function manualSplit(player, partner) {
  await field(player).fill("13");
  await expect(slider(player)).toHaveCount(2);
  await expect(slider(player).first()).toHaveValue("13");
  await field(player).press("Enter");
  await expect(field(partner)).toHaveValue("10");
  await expect(field(partner, 1)).toHaveValue("5");
  await revision(player, 1);
  await capture(player, "manual-price");
  await slider(player).nth(1).press("Home");
  await expect(field(player)).toHaveValue("13");
  await expect(field(partner, 1)).toHaveValue("5");
  await revision(player, 2);
  await commitAmount(player, 0, "12", 3);
  await revision(partner, 3);
  await commitAmount(partner, 0, "8", 4);
  await commitAmount(partner, 1, "10", 5);
  await revision(player, 5);
  await step(player, "rewards");
  await step(partner, "rewards");
  await commitAmount(player, 2, "3", 6);
  await revision(partner, 6);
  await expect(field(partner, 2)).toHaveValue("4");
  await commitAmount(partner, 2, "5", 7);
  await revision(player, 7);
  await expect(field(player, 3)).toHaveValue("2");
}

async function checkPendingReview(player, partner) {
  const rewards = root(player).locator('nav [data-party-step="rewards"]');
  await expect(rewards).toHaveAttribute("data-incomplete", "");
  await expect(root(player).locator("[data-party-feedback]")).toContainText("No choices yet · 0/1");
  await root(player).locator('[data-loot-choice="need"]').click();
  await revision(partner, 8);
  await revision(player, 8);
  await step(player, "review");
  await expect(rewards).toHaveAttribute("data-incomplete", "");
  await expect(rewards).not.toHaveAttribute("data-complete", "");
  await expect(button(player, "approve")).toBeDisabled();
  await step(player, "rewards");
  return rewards;
}

async function reviewExchange(player, partner) {
  const rewards = await checkPendingReview(player, partner);
  await root(partner).locator('[data-loot-choice="pass"]').click();
  await stage(partner, "approval");
  await stage(player, "approval");
  await capture(player, "manual-rewards", 360);
  await step(player, "review");
  await step(partner, "review");
  await expect(rewards).toHaveAttribute("data-complete", "");
  await expect(root(player).locator("tbody [data-shared-actor]")).toHaveCount(2);
  await expect(root(player).locator("[data-party-line]")).toHaveCount(4);
  await expect(root(player).locator("[data-loot-distribution]")).toHaveCount(1);
  await expect(root(player).locator("tfoot [data-subtotal]")).toHaveCount(2);
  await expect(field(player)).toHaveCount(0);
  await capture(player, "review", 594);
  await capture(player, "review-narrow", 360);
  await click(player, "approve");
  await expect(root(partner)).toContainText("1 of 2");
  await click(partner, "approve");
  await stage(player, "paid");
}

test("both players balance currencies and claim a unique reward", async ({ world }) => {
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
