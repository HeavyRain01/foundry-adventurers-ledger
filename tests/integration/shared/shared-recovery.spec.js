import { test, expect } from "../helpers/world.js";
import {
  root,
  setup,
  click,
  ledger,
  createParty,
  sendExact,
  openHistory,
} from "../helpers/shared-flow.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { capture } from "../helpers/shared-reports.js";
import { fillRewards } from "../helpers/rewards.js";

async function tab(panel, key, host = panel) {
  const button = host.locator('nav [data-party-step="' + key + '"]');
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

async function switchTabs(panel, header, seed, third) {
  await panel.locator('[data-as-actor="' + third.actorId + '"]').check();
  await expect(panel).toHaveAttribute("data-step", "review");
  await tab(panel, "price", header);
  await expect(panel.locator("[data-share-amount]")).toHaveValue("6");
  await tab(panel, "rewards", header);
  await panel.locator("[data-manager-view]").check();
  await expect(panel).toHaveAttribute("data-step", "rewards");
  await panel.locator('[data-as-actor="' + seed.actorId + '"]').check();
  await expect(panel).toHaveAttribute("data-step", "rewards");
  await tab(panel, "review", header);
  await expect(header.locator('[data-party-step=review][aria-current="true"]')).toHaveText(
    /Review/,
  );
  await panel.locator("[data-manager-view]").click();
  await expect(panel.locator("[data-direct-vote],[data-approvals]")).toHaveCount(0);
}

async function tryReview({ gm, seed, third }) {
  const panel = gm.locator("[data-shared-preview]");
  const header = gm.locator(".invoices-review-page__header");
  await panel.locator('[data-as-actor="' + seed.actorId + '"]').check();
  await header.locator("[data-player-alert] input[value=open]").check();
  const send = gm.getByRole("button", { name: "Send shared quote" });
  await panel.locator("[data-share-amount]").fill("28");
  await expect(send).toBeDisabled();
  await price(panel, 8);
  await expect(send).toBeEnabled();
  await expect(panel).toHaveAttribute("data-revision", "1");
  await tab(panel, "review", header);
  await expect(panel.locator("tbody [data-shared-actor]")).toHaveCount(3);
  await expect(panel.locator('[data-shared-action="approve"]')).toHaveCount(0);
  await switchTabs(panel, header, seed, third);
  await expect(send).toBeEnabled();
  expect(await ledger(gm)).toHaveLength(0);
  await gm.getByRole("button", { name: "Send shared quote" }).click();
  await expect(root(gm)).toBeVisible();
  await gm.evaluate((id) => game.actors.get(id).update({ "system.currency.gp": 1 }), third.actorId);
  const [{ shared }] = await ledger(gm);
  expect(shared.shares.find((row) => row.actorId === seed.actorId).amounts).toEqual([800, 300]);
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

async function switchLiveTabs(panel, actorId) {
  await panel.locator('[data-as-actor="' + actorId + '"]').check();
  await expect(panel).toHaveAttribute("data-step", "review");
  await tab(panel, "rewards");
  await panel.locator("[data-manager-view]").check();
  await expect(panel).toHaveAttribute("data-step", "rewards");
  await panel.locator('[data-as-actor="' + actorId + '"]').check();
  await expect(panel).toHaveAttribute("data-step", "rewards");
  await tab(panel, "price");
}

async function repair({ gm, third, guest, partner }) {
  const panel = root(gm);
  await panel.locator("[data-approvals]").click();
  await expect(panel.locator('[data-player="' + third.payerId + '"]')).toBeDisabled();
  await expect(panel.locator("[data-party-feedback]")).toContainText("Mira needs 6 gp and has 1");
  await capture(gm, "blocked-proxy");
  await panel.locator("[data-approvals]").click();
  await panel.locator('[data-as-actor="' + third.actorId + '"]').check();
  await expect(panel.locator("[data-direct-vote]")).toBeDisabled();
  await expect(panel.locator("[data-party-feedback]")).toContainText("Mira needs 6 gp and has 1");
  await switchLiveTabs(panel, third.actorId);
  await price(panel, 1);
  await expect(panel).toHaveAttribute("data-revision", "3");
  await expect(root(guest).locator("[data-share-amount]")).toHaveValue("1");
  await expect(root(partner)).toHaveAttribute("data-stage", "contributions");
  await tab(root(partner), "price");
  await price(root(partner), 11);
  await expect(panel).toHaveAttribute("data-revision", "4");
  await capture(gm, "repaired-share");
  const [{ shared }] = await ledger(gm);
  expect(shared.votes).toEqual([]);
  expect(shared.shares.find((row) => row.actorId === third.actorId).amounts).toEqual([100, 300]);
  await tab(panel, "review");
  await expect(panel.locator("[data-approvals]")).toHaveCount(0);
  await click(gm, "approveFor");
  await expect(panel).toHaveAttribute("data-revision", "5");
  await panel.locator("[data-manager-view]").click();
}

async function finish({ gm, player, partner, seed, other, third }) {
  for (const [index, page] of [player, partner].entries()) {
    await tab(root(page), "review");
    await click(page, "approve");
    if (index === 0) await expect(root(gm)).toHaveAttribute("data-revision", "6");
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

async function sendTippedExchange(flow) {
  const { player, partner, form } = flow;

  await fillRewards(form, [["gp", 2]]);
  await sendExact(flow);
  await price(root(player), 12);
  await expect(root(partner).locator("[data-tip-value]")).toHaveText("2 gp");
  await tab(root(partner), "review");
  await click(partner, "approve");
  await expect(root(player)).toContainText("1 of 2 approved");
}

test("Act as can give the final approval on a tipped exchange", async ({ world }) => {
  const flow = await setup(world);
  const { gm, player, seed } = flow;
  const panel = root(gm);
  const approvals = panel.locator("[data-approvals]");

  await sendTippedExchange(flow);
  await openHistory(gm);
  await expect(panel.locator("[data-party-tip]")).toContainText("party tip of 2 gp");
  await panel.locator('[data-as-actor="' + seed.actorId + '"]').check();
  await tab(panel, "review");
  await expect(panel.locator("[data-party-tip]")).toContainText("party tip would drop by 2 gp");
  await expect(approvals).toHaveCount(0);
  await expect(panel.locator("[data-direct-vote]")).toHaveText(/Approve for Payer/);
  await expect(panel.locator("[data-party-feedback]")).toContainText("settles the split");
  await capture(gm, "tipped-gm-review");
  await capture(gm, "tipped-gm-review-wide", 1252);
  await click(gm, "approveFor");
  await expect(root(player)).toHaveAttribute("data-stage", "paid");
  await expect(panel.locator(".invoices-settlement-history")).toContainText("approved for Payer");
  await expect(root(player).locator("[data-tip-value]")).toHaveText("2 gp");
  expect((await ledger(gm))[0].shared.proxies).toEqual([
    { recipientId: seed.payerId, gmId: await gm.evaluate(() => game.user.id) },
  ]);
});
