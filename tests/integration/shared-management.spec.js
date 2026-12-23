import { writeReminder } from "./helpers/shared-reminder.js";
import { checkDinnerReport } from "./helpers/shared-statistics.js";
import { checkDinner } from "./helpers/shared-history.js";
import { test, expect } from "./helpers/world.js";
import { history } from "./helpers/invoice.js";
import { capturePane } from "./helpers/history-pane.js";
import {
  setup,
  send,
  sendExact,
  scheduled,
  root,
  click,
  accept,
  ledger,
  balances,
} from "./helpers/shared-flow.js";
async function openInterrupted(gm) {
  const panel = await history(gm);
  const card = panel.locator("article.invoices-shared-history-card");
  await panel.locator('[name="type"]').selectOption("shared");
  await panel.locator('[name="status"]').selectOption("processing");
  await expect(card).toContainText("Needs review");
  await expect(card.locator('[data-side="confirmed"]')).toContainText("10 gp of 20 gp");
  await expect(card.locator('[data-side="uncertain"]')).toContainText(/10 (gp|Gold)/);
  await capturePane(panel, 828, test.info(), "history-review");
  await card.locator("[data-history-open]").first().click();
  const detail = panel.locator("[data-shared-history]");
  await expect(detail).toContainText("Check before retry");
  await capturePane(panel, 828, test.info(), "recovery-detail");
  await detail.locator("[data-open-shared]").click();
  return { panel, card, detail };
}

async function checkAndResume(gm, player) {
  await expect(root(player)).toHaveAttribute("data-stage", "review");
  expect(await balances(gm)).toEqual([10, 30]);
  await checkDinnerReport(gm, false);
  const { panel, card, detail } = await openInterrupted(gm);
  await root(gm).screenshot({ path: test.info().outputPath("interrupted.png") });
  await click(gm, "check");
  await accept(gm);
  await expect(root(gm)).toHaveAttribute("data-stage", "verified");
  await click(gm, "resume");
  await accept(gm);
  await expect(root(player)).toHaveAttribute("data-stage", "paid");
  expect(await balances(gm)).toEqual([10, 20]);
  const [invoice] = await ledger(player);
  expect(invoice.shared.movements).toHaveLength(2);
  expect(invoice.shared.plans).toBeUndefined();
  expect(invoice.shared.activeWrite).toBeUndefined();
  await expect(card).toHaveCount(0);
  await root(gm).locator("[data-party-done]").click();
  await gm.locator("[data-pane-controls]:visible [value=history]").click();
  await expect(detail).toHaveAttribute("data-shared-history", "paid");
  await expect(detail.locator("[data-open-shared]")).toHaveCount(0);
  await detail.locator("[data-card-collection]").click();
  await expect(panel.locator("[data-grid-title]")).toBeFocused();
  await panel.locator('[name="status"]').selectOption("paid");
  await expect(card).toContainText("Party paid");
}

test("GM reconciles an interrupted payment and resumes only the outstanding Actor", async ({
  world,
}) => {
  const flow = await setup(world, true);
  const { gm, player, other } = flow;
  await send(flow);
  await expect(root(player).locator("[data-share-slider]")).toHaveCount(2);
  await gm.evaluate((id) => {
    const handle = Hooks.on("preUpdateActor", (actor, changes) => {
      if (actor.id !== id || !changes.system?.currency) return;
      Hooks.off("preUpdateActor", handle);
      return false;
    });
  }, other);
  await click(player, "approve");
  await checkAndResume(gm, player);
  await checkDinnerReport(gm, true);
});

async function remind(gm, player) {
  await gm.keyboard.press("Escape");
  const panel = await history(gm);
  const card = panel.locator(".invoices-history-record-card");
  await expect(card.locator(".invoices-history-record-card__recipients img")).toHaveCount(2);
  await card.locator("[data-history-open]").first().click();
  const detail = panel.locator("[data-shared-history]");
  await expect(detail.locator("[data-open-shared]")).toBeVisible();
  await capturePane(panel, 828, test.info(), "active-gm");
  await detail.locator("[data-invoice-remind]").click();
  await writeReminder(gm, "Please confirm before nightfall.");
  await expect(root(player).locator(".invoices-reminder-text strong")).toHaveText(
    "Please confirm before nightfall.",
  );
}

test("every participating player approves, including after a reminder", async ({ world }) => {
  const flow = await setup(world);
  const { gm, player, partner } = flow;
  await sendExact(flow);
  await expect(root(player)).toBeVisible();
  await expect(root(player).locator('[data-shared-action="propose"]')).toHaveCount(0);
  await root(player).locator("[data-share-amount]").fill("7");
  await remind(gm, player);
  await expect(root(player).locator("[data-share-amount]")).toHaveValue("7");
  await expect(root(player).locator("[data-share-amount]")).toBeFocused();
  await expect(root(player).locator("[data-shared-error]")).toBeHidden();
  await expect(root(player).locator("[data-party-percent]")).toHaveText("35%");
  await expect(root(partner).locator("[data-share-amount]")).toHaveValue("10");
  await root(player).locator("[data-share-amount]").press("Tab");
  await coverGap(partner, "13");
  await expect(root(player)).toHaveAttribute("data-revision", "3");
  await click(player, "approve");
  await expect(root(partner)).toContainText("1 of 2");
  await click(partner, "approve");
  await expect(root(player)).toHaveAttribute("data-stage", "paid");
  await expect(root(partner)).toHaveAttribute("data-stage", "paid");
  expect(await balances(gm)).toEqual([13, 17]);
  await checkDinner(partner, "Elin", 13, 65);
});

async function coverGap(partner, amount) {
  await expect(root(partner)).toHaveAttribute("data-stage", "contributions");
  const field = root(partner).locator("[data-share-amount]");
  await expect(field).toHaveValue("10");
  await field.fill(amount);
  await field.press("Enter");
}

test("History distinguishes a passed share from the paid party bill", async ({ world }) => {
  const flow = await setup(world);
  const { player, partner, gm } = flow;
  await sendExact(flow);
  const amount = root(player).locator("[data-share-amount]");
  await amount.fill("0");
  await amount.press("Enter");
  await coverGap(partner, "20");
  await click(player, "approve");
  await expect(root(partner)).toContainText("1 of 2");
  await click(partner, "approve");
  await expect(root(player)).toHaveAttribute("data-stage", "paid");
  await checkDinner(player, "Cora", 0, 0);
  await checkDinner(partner, "Elin", 20, 100);
  await root(gm).locator("[data-party-done]").click();
  const historyPanel = await history(gm);
  await expect(historyPanel.locator(".invoices-shared-history-card__count")).toContainText(
    "1 of 2",
  );
  await historyPanel.locator("[data-history-open]").first().click();
  await capturePane(historyPanel, 828, test.info(), "settled-gm");
  await historyPanel.locator("[data-copy-transaction]").click();
  await verifyFreshDraft(gm);
});

test("GM can revise a delivery time, issue early and cancel the outstanding quote", async ({
  world,
}) => {
  const flow = await setup(world, true);
  const { gm, player } = flow;
  await scheduled(flow);
  await click(gm, "editTime");
  await gm.locator("dialog [data-clock]:visible").last().fill("13:00", { timeout: 15000 });
  await accept(gm);
  await accept(gm);
  await expect(root(gm)).toContainText("13:00");
  await click(gm, "issueNow");
  await accept(gm);
  await expect(root(player)).toBeVisible();
  await click(gm, "cancelQuote");
  await accept(gm);
  await expect(root(player)).toHaveAttribute("data-stage", "cancelled");
  await gm.evaluate(() => game.time.advance(172800));
  expect(await ledger(player)).toHaveLength(1);
  expect(await balances(gm)).toEqual([20, 30]);
});
test.describe("shared schedule receipt", () => {
  test.use({ inspectReceipts: true });
  test("opens one group from the receipt, then copies the cancelled quote as a clean draft", async ({
    world,
  }) => {
    const flow = await setup(world, true);
    const { gm } = flow;
    await send(flow, true);
    const receipt = gm.locator("[data-delivery-receipt]");
    await expect(receipt.locator(".invoices-delivery-receipt__recipient")).toHaveCount(2);
    await receipt.screenshot({ path: test.info().outputPath("scheduled-receipt.png") });
    await receipt.locator("[data-delivery-open]").click();
    await expect(root(gm)).toHaveAttribute("data-stage", "scheduled");
    await expect(root(gm)).toContainText("10 gp");
    await click(gm, "issueNow");
    await accept(gm);
    await click(gm, "cancelQuote");
    await accept(gm);
    await click(gm, "copy");
    await verifyFreshDraft(gm);
  });
});

async function verifyFreshDraft(gm) {
  const fresh = gm.locator("[data-one-off-composer]:visible");
  await expect(fresh.locator('[data-delivery="shared"]')).toHaveAttribute("aria-pressed", "true");
  await expect(fresh.locator("[data-recipient-pair]:checked")).toHaveCount(2);
  await expect(fresh.locator("[data-share-weight], [data-approver]")).toHaveCount(0);
  await expect(fresh.locator("[name=title]")).toHaveValue("Dinner at the Kingfisher");
  expect(await ledger(gm)).toHaveLength(1);
}
