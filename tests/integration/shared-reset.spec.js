import { test, expect } from "./helpers/world.js";
import { root, setup, ledger, send, click } from "./helpers/shared-flow.js";
import { need, pass, synced, finishRolls } from "./helpers/shared-rolls.js";
import { capture } from "./helpers/shared-reports.js";
import { fillRewards } from "./helpers/rewards.js";
import { closeLedger, dismissResolutionWarnings } from "./helpers/manager.js";
import { history } from "./helpers/invoice.js";
import {
  addObservers,
  checkResetChat,
  captureResetChat,
  resetCount,
} from "./helpers/shared-reset-chat.js";

const ring = (page, copy) => root(page).locator('[data-loot-copy="' + copy + '"]');
const log = (panel) => panel.locator("[data-loot-reset-log]");
const trigger = "[data-reset-roll]";

async function openQuote(world) {
  await addObservers(world.gm);
  const flow = await setup(world);
  const { gm, form } = flow;
  const uuid = await gm.evaluate(async () => {
    const item = await foundry.documents.Item.create({
      name: "Bonding ring",
      type: "loot",
      system: { quantity: 1 },
    });
    return item.uuid;
  });
  await form.locator("[data-catalog-prices] [data-currency-label=gp]").fill("");
  await fillRewards(form, [[{ uuid }, 3]]);
  await send(flow);
  return flow;
}

async function distribute(gm, player, partner) {
  const pages = [player, partner];
  for (const copy of [1, 2, 3]) {
    await Promise.all([
      (copy === 2 ? pass : need)(ring(player, copy)),
      (copy === 3 ? pass : need)(ring(partner, copy)),
    ]);
    await synced([gm, ...pages], copy * 2);
  }
  await expect(root(gm).locator(trigger)).toHaveCount(0);
  const revision = await finishRolls(pages, gm, 6);
  await click(player, "approve");
  await synced([gm, ...pages], revision + 1);
  for (const page of pages) await expect(root(page).locator(trigger)).toHaveCount(0);
  return revision + 1;
}

async function confirmReset(gm) {
  const panel = root(gm);
  const reset = panel.locator(trigger);
  await expect(reset).toHaveAccessibleName("Reset roll for Bonding ring · Copy 1 of 3");
  await capture(gm, "reset-ready");
  await reset.press("Enter");
  await expect(panel.locator("[data-reset-cancel]")).toBeFocused();
  await panel.locator("[data-reset-cancel]").press("Escape");
  await expect(reset).toBeFocused();
  await reset.click();
  await panel.locator("[data-reset-cancel]").click();
  await expect(reset).toHaveAttribute("aria-expanded", "false");
  expect(await resetCount(gm)).toBe(0);
  await reset.click();
  await capture(gm, "reset-confirm");
  await capture(gm, "reset-narrow", 360);
  await click(gm, "resetLoot");
}

async function checkReset(gm, player, partner) {
  const panel = root(gm);
  const [{ shared }] = await ledger(gm);
  expect(shared.votes).toEqual([]);
  expect(shared.rolls).toEqual([]);
  expect(shared.shares.map((row) => row.amounts[0])).toEqual([1, 1]);
  await expect(log(panel).locator("summary")).toBeFocused();
  await expect(log(panel)).toContainText("reset the roll for Bonding ring · Copy 1 of 3");
  await expect(log(panel).locator(".fa-crown")).toHaveCount(1);
  await capture(gm, "reset-log");
  for (const page of [player, partner]) {
    await expect(ring(page, 1)).toContainText("0 of 2 answered");
    await expect(ring(page, 1).locator('[aria-pressed="true"]')).toHaveCount(0);
    await expect(ring(page, 2).locator('[aria-pressed="true"]')).toHaveCount(1);
    await expect(log(root(page))).toHaveCount(1);
  }
  await capture(player, "reset-choices");
}

async function settled(gm, player, partner) {
  await click(partner, "approve");
  await expect(root(partner).locator('[data-shared-action="withdrawVote"]')).toBeVisible();
  await click(player, "approve");
  await expect(root(gm)).toHaveAttribute("data-stage", "paid");
  await expect(root(gm).locator(trigger)).toHaveCount(0);
  const totals = await gm.evaluate(() =>
    game.actors
      .filter((actor) => ["Cora", "Elin"].includes(actor.name))
      .map((actor) =>
        actor.items
          .filter((item) => item.name === "Bonding ring")
          .reduce((n, item) => n + item.system.quantity, 0),
      )
      .sort(),
  );
  expect(totals).toEqual([1, 2]);
  await root(gm).locator("[data-party-done]").click();
  await checkHistory(gm);
  expect(await resetCount(gm)).toBe(1);
  await captureResetChat(gm);
}

async function checkHistory(gm) {
  await dismissResolutionWarnings(gm);
  await closeLedger(gm);
  const panel = await history(gm);
  await panel.locator("[data-history-open]").first().click();
  const detail = panel.locator("[data-shared-history]");
  await expect(detail.locator(trigger)).toHaveCount(0);
  await log(detail).locator("summary").click();
  await expect(log(detail).locator(".fa-crown")).toBeVisible();
  await expect(detail.locator(".invoices-loot-roll-record")).toHaveCount(0);
  await detail.screenshot({ path: test.info().outputPath("reset-history.png") });
  await closeLedger(gm);
}

test("only the GM can reset one rolled copy before settlement and keep its scores in History", async ({
  world,
}) => {
  test.setTimeout(150000);
  const { gm, player, partner } = await openQuote(world);
  const revision = await distribute(gm, player, partner);
  await confirmReset(gm);
  await synced([gm, player, partner], revision + 1);
  await checkReset(gm, player, partner);
  await checkResetChat(gm, [player, partner], "Bonding ring · Copy 1 of 3");
  await Promise.all([need(ring(player, 1)), pass(ring(partner, 1))]);
  await synced([gm, player, partner], revision + 3);
  await expect(log(root(gm))).toHaveAttribute("open", "");
  await settled(gm, player, partner);
});
