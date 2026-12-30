import { incoming, issue, seedActor } from "../helpers/invoice.js";
import { openManager } from "../helpers/manager.js";
import { paySelected } from "../helpers/payment.js";
import { matchPaneWidth } from "../helpers/place-detail.js";
import { expect, test } from "../helpers/world.js";

async function capture(player, panel, width, name) {
  const stage = player.locator(".invoices-player-ledger .invoices-stage");
  await panel.focus();
  const extra = await stage.evaluate(
    (node) =>
      window.innerWidth -
      node.clientWidth +
      parseFloat(getComputedStyle(node).paddingLeft) +
      parseFloat(getComputedStyle(node).paddingRight),
  );
  await player.setViewportSize({ width: Math.round(width + extra), height: 1080 });
  await matchPaneWidth(panel, player, width);
  await stage.screenshot({
    path: test.info().outputPath(name + ".png"),
    style: "#tooltip, #notifications {visibility:hidden}",
  });
}

async function checkFilters(player, ledger, panel) {
  await capture(player, panel, 828, "wide");
  await capture(player, panel, 412, "narrow");
  await ledger.locator("[data-workspace-picker] summary").click();
  await ledger.locator("[data-pane-labels]").press("Space");
  await ledger.locator("[data-workspace-picker] summary").click();
  await panel.locator("[name=type]").selectOption("recurring");
  await player
    .locator("#notifications .notification")
    .filter({ hasText: /screen resolution|no Token in this Scene/i })
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
  await expect(panel.getByText("No matching invoices")).toBeVisible();
  await expect(panel.locator("[data-pending-hint]")).toBeHidden();
  await expect(ledger.locator("[data-pane-controls]:visible [data-pending-count]")).toHaveText("2");
  const row = ledger.locator("[data-pane-controls]:visible");
  const pending = row.locator('[value="pending"]');
  const history = row.locator('[value="history"]');
  await expect(pending).toHaveCSS("width", "36px");
  await expect(history).toHaveCSS("width", "36px");
  await capture(player, panel, 412, "filtered");
  await panel.locator("[data-history-clear]").click();
  await expect(panel.locator("[data-history-open]")).toHaveCount(2);
  await player.setViewportSize({ width: 1440, height: 1000 });
}

async function checkHistory(ledger) {
  await ledger.locator("[data-workspace-picker] summary").click();
  await ledger.locator("[data-workspace-columns='3']").click();
  const history = ledger.locator('[data-manager-panel="history"]:visible');
  await expect(ledger.locator("[data-pane-controls]:visible")).toHaveCount(3);
  await expect(ledger.locator("[data-manager-panel=compose]")).toHaveCount(0);
  await history.locator("[name=status]").selectOption("pending");
  await expect(history.locator("[data-history-open]")).toHaveCount(1);
  await history.locator("[data-history-open]").click();
  await expect(history.locator(".invoices-history-record")).toBeVisible();
}

async function settleInvoices(player, ledger, panel, popup, badge) {
  for (const count of [1, 0]) {
    await panel.locator("[data-history-open]").first().press("Space");
    await popup.getByRole("button", { name: "Pay full balance" }).click();
    await expect(panel.locator("[data-history-open]")).toHaveCount(count);
    if (count) await expect(badge).toHaveText("1");
  }
  await expect(ledger.locator("[data-pending-count]:visible")).toHaveCount(0);
  await expect(badge).toBeHidden();
  await expect(panel.getByText("You’re all caught up!")).toBeVisible();
  await ledger.locator("[data-workspace-picker] summary").click();
  await ledger.locator("[data-pane-labels]").click();
  await ledger.locator("[data-workspace-picker] summary").click();
  await capture(player, panel, 412, "caught-up");
}

test("player Pending keeps its own filters, opens invoices and updates every badge", async ({
  world,
}) => {
  test.setTimeout(110000);
  const seed = await seedActor(world.gm);
  const player = await world.open("Payer");
  const warning = player
    .locator("#notifications .notification")
    .filter({ hasText: /screen resolution|no Token in this Scene/i });
  await player.addLocatorHandler(warning.first(), (note) => note.evaluate((node) => node.click()));
  const popup = incoming(player);
  await issue(world.gm, seed, "Guild courier delivery", 5);
  await paySelected(popup, [[/ · Gold$/, 2]]);
  await issue(world.gm, seed, "Stable and feed", 3);
  await expect(popup.getByRole("heading", { name: "Stable and feed" })).toBeVisible();
  await popup.locator("[data-card-collection]").click();
  const badge = player.locator("[data-invoice-manager] [data-pending-count]");
  await expect(badge).toHaveText("2");
  const ledger = await openManager(player);
  const panel = ledger.locator('[data-manager-panel="pending"]:visible');
  await expect(panel.locator("[data-history-open]")).toHaveCount(2);
  await expect(panel.getByText("Partially paid", { exact: true })).toBeVisible();
  await checkFilters(player, ledger, panel);
  await checkHistory(ledger);
  await settleInvoices(player, ledger, panel, popup, badge);
});
