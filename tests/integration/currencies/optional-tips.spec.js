import { test, expect } from "../helpers/world.js";
import { openManager } from "../helpers/manager.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { sendAndOpen } from "../helpers/review.js";
import {
  seedActor,
  compose,
  incoming,
  sendOneOff,
  historyRecord,
  history,
  useOriginalCoins,
} from "../helpers/invoice.js";
import { setup, sendExact, root, click, balances, ledger } from "../helpers/shared-flow.js";
import { openHistory } from "../helpers/shared-flow.js";
import { narrowInvoice } from "../helpers/pane-width.js";

async function capture(pane, width, info, name) {
  await pane.page().setViewportSize({ width: 1550, height: 2100 });
  await narrowInvoice(pane, width, 1800);
  await pane.screenshot({
    path: info.outputPath(name + ".png"),
    animations: "disabled",
    style: "#tooltip,#notifications{visibility:hidden}",
  });
}

async function ferry(gm, open) {
  const seed = await seedActor(gm);

  await gm.evaluate(
    (id) =>
      game.actors
        .get(id)
        .update({ "system.currency.gp": 3 })
        .then(() => true),
    seed.actorId,
  );

  const manager = await openManager(gm);

  await manager.getByLabel("Pane 1 destination").locator('[value="currencies"]').click();
  const settings = manager.locator('[data-pane-key="currencies"]');

  await settings.getByRole("checkbox", { name: /Show cp by default/i }).uncheck();
  await settings.locator('[data-currency="save"]').click();
  await expect(settings.locator('[data-currency="save"]')).toBeDisabled();

  const player = await open("Payer");
  const form = await compose(gm, { ...seed, description: "Ferry crossing", amount: 2 });

  await form.locator("[data-catalog-prices] [data-currency-label=sp]").fill("5");
  await sendOneOff(form);

  return incoming(player);
}

async function customAmount(pane, info) {
  const input = pane.locator("[data-tip-amount]");

  await expect(input).toBeFocused();
  await input.fill("8");
  await expect(pane.locator("[data-action=accept]")).toBeDisabled();
  await capture(pane, 412, info, "short");
  await input.fill("4");
  await expect(pane.locator("[data-wallet-change]")).toHaveText("1 sp");
  await capture(pane, 412, info, "custom");
  await input.press("Escape");
}

test("Optional tip rounds down, clears for installments and returns only real change", async ({
  world: { gm, open },
}, info) => {
  const pane = await ferry(gm, open);
  const choose = (percent) => pane.locator('[data-tip-choice][value="' + percent + '"]').check();

  await expect(pane.locator("[data-tip-value]")).toHaveText("0 sp");
  await choose(10);
  await expect(pane.locator("[data-wallet-change]")).toHaveText("3 sp");
  await expect(pane.locator("[data-tip-value]")).toHaveText("2 sp");
  await capture(pane, 412, info, "rounded");
  await choose("custom");
  await customAmount(pane, info);
  await expect(pane.locator("[data-tip-value]")).toHaveText("2 sp");
  await pane.locator("[data-choose-payment]").click();
  await expect(pane.locator("[data-payment-tip]")).toBeHidden();
  await pane.locator("[data-cancel-payment]").click();
  await expect(pane.locator("[data-tip-value]")).toHaveText("0 sp");
  await choose(10);
  await expect(pane.locator("[data-wallet-change]")).toHaveText("3 sp");
  await pane.locator("[data-action=accept]").click();
  await expect.poll(async () => (await ledger(gm))[0]?.status).toBe("paid");

  const receipt = await historyRecord(gm);

  await expect(receipt.locator("[data-tip-value]")).toHaveText("2 sp");
  await expect(receipt.locator("[data-wallet-change]")).toHaveText("3 sp");
  await capture(receipt, 412, info, "ferry-receipt");
});

async function expectApprovedTip(partner) {
  await expect(root(partner).locator("[data-party-tip]")).toContainText(
    "Approved. Without your share, the tip would drop by 2 gp",
  );
}

test("Shared tip resets votes and keeps wallets private", async ({ world }, info) => {
  const flow = await setup(world);
  const { gm, player, partner } = flow;
  const field = root(player).locator("[data-share-amount]");

  await sendExact(flow);
  await field.fill("12");
  await expect(root(player).locator("[data-party-tip]")).toContainText(
    "party tip would drop by 2 gp",
  );
  await expect(root(partner).locator("[data-tip-value]")).toHaveText("0 gp");
  await field.press("Enter");
  await expect(root(partner).locator("[data-tip-value]")).toHaveText("2 gp");
  await capture(root(player), 594, info, "party-tip");
  await click(partner, "approve");
  await expect(root(player)).toContainText("1 of 2 approved");
  await expectApprovedTip(partner);
  await capture(root(partner), 594, info, "waiting");
  await withdrawAndApprove(partner, player);
  await field.fill("13");
  await field.press("Enter");
  await expect(root(partner).locator("[data-tip-value]")).toHaveText("3 gp");
  await click(player, "approve");
  await expect(root(partner)).toContainText("1 of 2 approved");
  expect(await balances(gm)).toEqual([20, 30]);
  await click(partner, "approve");
  await expect(root(player)).toHaveAttribute("data-stage", "paid");
  expect(await balances(gm)).toEqual([7, 20]);
  await capture(root(player), 594, info, "party-receipt");
  await checkHistory(gm, player, info);
});

async function approveTippedShare(gm, partner) {
  await expect(root(gm).locator("[data-approvals]")).toHaveCount(0);
  await root(gm).getByRole("button", { name: "Approve for Bystander" }).press("Enter");
  await expectApprovedTip(partner);
}

test("GM can withdraw a tipped vote and changing the offer clears it", async ({ world }) => {
  const flow = await setup(world);
  const { gm, player, partner, other } = flow;
  const field = root(player).locator("[data-share-amount]");
  const approvals = root(gm).locator("[data-approvals]");

  await sendExact(flow);
  await field.fill("12");
  await field.press("Enter");
  await expect(root(partner).locator("[data-tip-value]")).toHaveText("2 gp");
  await openHistory(gm);
  await root(gm)
    .locator('[data-as-actor="' + other + '"]')
    .check();
  await approveTippedShare(gm, partner);
  await expect(approvals).toHaveCount(0);
  await root(gm).getByRole("button", { name: "Withdraw for Bystander" }).click();
  await expect(root(partner).locator("[data-share-amount]")).toBeEnabled();
  await approveTippedShare(gm, partner);
  await field.fill("10");
  await field.press("Enter");
  await expect(root(gm).locator("[data-tip-value]")).toHaveText("0 gp");
  await expect(root(gm).locator("[data-direct-vote]")).toBeEnabled();
  await root(gm).locator("[data-manager-view]").check();
  await expect(approvals).toBeVisible();
  expect((await ledger(gm))[0].shared).toMatchObject({ votes: [], proxies: [] });
  expect(await balances(gm)).toEqual([20, 30]);
});

async function withdrawAndApprove(partner, player) {
  const field = root(partner).locator("[data-share-amount]");

  await expect(field).toBeDisabled();
  await click(partner, "withdrawVote");
  await expect(field).toBeFocused();
  await expect(root(player)).toHaveAttribute("data-revision", "3");
  await click(partner, "approve");
  await expect(root(player)).toHaveAttribute("data-revision", "4");
}

test("A tipped batch receipt shows actual spending only on the paying recipient", async ({
  world: { gm, open },
}) => {
  const seed = await seedActor(gm, { shared: true });
  const player = await open("Payer");
  const form = await compose(gm, { ...seed, description: "Two crossings", amount: 10 });

  await chooseRecipient(form, seed.actorId, seed.bystanderId);
  await useOriginalCoins(gm);
  await form.getByRole("button", { name: "Review transaction" }).click();
  await sendAndOpen(gm.locator(".invoices-review-page:visible"), "Send to 2 recipients");

  const invoice = incoming(player);

  await invoice.locator('[data-tip-choice][value="10"]').check();
  await expect(invoice.locator("[data-tip-total]")).toHaveText("11 gp");
  await invoice.locator("[data-action=accept]").click();
  await expect
    .poll(async () => (await ledger(gm)).filter((entry) => entry.status === "paid").length)
    .toBe(1);

  const panel = await history(gm);

  await panel
    .locator(".invoices-history-record-card__title")
    .filter({ hasText: "Two crossings" })
    .click();

  const rows = panel.locator("[data-history-recipient]");

  await expect(rows.filter({ hasText: "Payer" })).toContainText("11 gp paid");
  await expect(rows.filter({ hasText: "Bystander" })).toContainText("10 gp due");
});

async function checkHistory(gm, player, info) {
  const receipt = await historyRecord(gm);

  await expect(receipt.locator("[data-tip-value]")).toHaveText("3 gp");
  await capture(receipt, 828, info, "gm-history");
  const personal = await historyRecord(player);

  await expect(personal.locator("[data-wallet]")).toHaveCount(1);
  await expect(personal.locator("[data-tip-total]")).toHaveText("23 gp");
  await capture(personal, 412, info, "player-history");
}
