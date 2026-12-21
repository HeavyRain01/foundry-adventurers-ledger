import { test, expect } from "./helpers/world.js";
import { root, setup, click, ledger, createParty } from "./helpers/shared-flow.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { capture } from "./helpers/shared-reports.js";
import { fillRewards } from "./helpers/rewards.js";

async function tab(panel, key) {
  const button = panel.locator('nav [data-party-step="' + key + '"]');
  await expect(button).toBeEnabled();
  await button.click();
  await expect(panel).toHaveAttribute("data-step", key);
}
async function price(panel, amount) {
  const field = panel.locator("[data-share-amount]").first();
  await field.fill(String(amount));
  await field.press("Enter");
}
async function prepare(world) {
  const [third] = await createParty(world.gm);
  const flow = await setup(world);
  const { gm, form } = flow;
  await gm.evaluate((id) => game.actors.get(id).update({ "system.currency.gp": 6 }), third.actorId);
  const guest = await world.open("Alice");
  await chooseRecipient(form, third.actorId, third.payerId);
  await fillRewards(form, [["gp", 9]]);
  await form.getByRole("button", { name: "Review transaction" }).click();
  return { ...flow, third, guest };
}

async function tryReview({ gm, seed, third }) {
  const panel = gm.locator("[data-shared-preview]");
  await panel.locator('[data-as-actor="' + seed.actorId + '"]').check();
  const send = gm.getByRole("button", { name: "Send shared quote" });
  await panel.locator("[data-share-amount]").fill("28");
  await expect(send).toBeDisabled();
  await price(panel, 8);
  await expect(send).toBeEnabled();
  await expect(panel).toHaveAttribute("data-revision", "1");
  await tab(panel, "review");
  await panel.locator('[data-shared-action="approve"]').click();
  await expect(panel).toHaveAttribute("data-revision", "2");
  await panel.locator('[data-as-actor="' + third.actorId + '"]').check();
  await expect(panel.locator("[data-share-amount]")).toHaveValue("6");
  await tab(panel, "rewards");
  await tab(panel, "review");
  await expect(panel.locator('[data-shared-action="approve"]')).toBeEnabled();
  await panel.locator("[data-manager-view]").click();
  await expect(panel.locator("[data-shared-action=proxy]")).toHaveCount(2);
  expect(await ledger(gm)).toHaveLength(0);
  await gm.getByRole("button", { name: "Send shared quote" }).click();
  await expect(root(gm)).toBeVisible();
  await gm.evaluate((id) => game.actors.get(id).update({ "system.currency.gp": 1 }), third.actorId);
  const [{ shared }] = await ledger(gm);
  expect(shared.shares.find((row) => row.actorId === seed.actorId).amounts).toEqual([8, 3]);
  expect(shared.votes).toEqual([]);
}

async function approvePair({ player, partner, guest }) {
  await tab(root(guest), "rewards");
  await tab(root(guest), "review");
  await expect(root(guest).locator('[data-shared-action="approve"]')).toBeDisabled();
  await tab(root(guest), "price");
  for (const [index, page] of [player, partner].entries()) {
    await tab(root(page), "review");
    await click(page, "approve");
    await expect(root(guest)).toHaveAttribute("data-revision", String(index + 1));
  }
  await tab(root(player), "price");
  await tab(root(player), "rewards");
  await expect(root(player).locator('[data-shared-action="withdrawVote"]')).toBeVisible();
}

async function repair({ gm, third, guest }) {
  const panel = root(gm);
  await panel.locator('[data-shared-action="proxy"][data-player="' + third.payerId + '"]').click();
  await expect(panel.locator("[data-party-feedback]")).toContainText("Mira needs 6 gp and has 1");
  await expect(panel.locator('[data-shared-action="approveFor"]')).toBeDisabled();
  await capture(gm, "blocked-proxy");
  await panel.locator('[data-as-actor="' + third.actorId + '"]').check();
  await tab(panel, "rewards");
  await tab(panel, "review");
  await tab(panel, "price");
  await price(panel, 1);
  await expect(panel).toHaveAttribute("data-revision", "3");
  await expect(root(guest).locator("[data-share-amount]")).toHaveValue("1");
  await capture(gm, "repaired-share");
  const [{ shared }] = await ledger(gm);
  expect(shared.votes).toEqual([]);
  expect(shared.shares.find((row) => row.actorId === third.actorId).amounts).toEqual([1, 3]);
  await tab(panel, "review");
  await click(gm, "proxy");
  await click(gm, "approveFor");
  await expect(panel).toHaveAttribute("data-revision", "4");
  await panel.locator("[data-manager-view]").click();
}

async function finish({ gm, player, partner, seed, other, third }) {
  for (const [index, page] of [player, partner].entries()) {
    await tab(root(page), "review");
    await click(page, "approve");
    if (index === 0) await expect(root(gm)).toHaveAttribute("data-revision", "5");
  }
  await expect(root(player)).toHaveAttribute("data-stage", "paid");
  const results = await gm.evaluate(
    (ids) => ids.map((actorId) => game.actors.get(actorId).system.currency.gp),
    [seed.actorId, other, third.actorId],
  );
  expect(results).toEqual([15, 22, 3]);
  await expect(root(gm).locator(".invoices-settlement-history")).toContainText(
    "Settled automatically",
  );
  await expect(root(gm).locator(".invoices-settlement-history")).toContainText(
    "approved for Alice",
  );
  await capture(gm, "proxy-history");
}
test("GM repairs a three-player exchange after two approvals and a blocked proxy", async ({
  world,
}) => {
  test.setTimeout(180000);
  const flow = await prepare(world);
  await tryReview(flow);
  await approvePair(flow);
  await repair(flow);
  await finish(flow);
});
