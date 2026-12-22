import { captureUI } from "./evidence.js";
import { root } from "./shared-flow.js";
import { test, expect } from "./world.js";
import { compareWidth } from "./pane-width.js";
import { capturePane } from "./history-pane.js";
import { openManager } from "./manager.js";
import { captureStatistics } from "./statistics.js";
const action = (root, type) => root.locator('[data-shared-action="' + type + '"]');

export async function resize(root, width) {
  await root.evaluate((el, pixels) => {
    const app = el.closest("dialog");
    foundry.applications.instances
      .get(app.id)
      .setPosition({ width: pixels, height: "auto", top: 20, left: 20 });
  }, width);
  await expect
    .poll(async () =>
      Math.round((await root.locator("xpath=ancestor::dialog").boundingBox()).width),
    )
    .toBe(width);
  await expect.poll(() => root.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(2);
}
export async function verifyActors(root, stranger) {
  const player = root.page();
  const unauthorized = await stranger.evaluate(async () => {
    const ledger = game.modules.get("adventurers-ledger").api;
    const summaries = await ledger.listInvoices();
    const envelopes = game.journal.map((entry) =>
      entry.getFlag("adventurers-ledger", "sharedQuote"),
    );
    return { count: summaries.length, plain: JSON.stringify(envelopes).includes("Kingfisher") };
  });
  expect(unauthorized).toEqual({ count: 0, plain: false });
  await expect(player.locator("[data-invoice-manager] [data-pending-count]")).toHaveText("1");
  await player.setViewportSize({ width: 1200, height: 1300 });
  await resize(root, 594);
  await root
    .locator("xpath=ancestor::dialog")
    .screenshot({ path: test.info().outputPath("actors.png") });
  await resize(root, 360);
  await root
    .locator("xpath=ancestor::dialog")
    .screenshot({ path: test.info().outputPath("actors-narrow.png") });
  await root.locator("[data-share-amount]").first().fill("35");
  await expect(action(root, "approve")).toBeDisabled();
  await root.locator("[data-share-amount]").first().press("Escape");
  await expect(root.locator("[data-share-amount]").first()).toHaveValue("10");
}

export async function checkReports(panel, actorId, rewards = false) {
  const gm = panel.page();
  await capturePane(panel, 828, test.info(), "history");
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "Statistics", exact: true }).click();
  const stats = ledger.locator('[data-manager-panel="statistics"]');
  const body = stats.locator(".invoices-statistics");
  await stats.evaluate((host) => {
    host.style.boxSizing = "content-box";
    host.style.width = "828px";
    host.style.minWidth = "828px";
    host.style.padding = "0";
  });
  const amounts = body.locator(".invoices-tender-totals");
  if (rewards) await body.getByLabel("Rewards", { exact: true }).check();
  await expect(amounts).toContainText(rewards ? /10 (Gold|gp)/ : /20 (Gold|gp)/);
  await expect(body.locator(".invoices-filter-block__summary")).toContainText(
    "1 matching transaction",
  );
  await captureStatistics(body, test.info().outputPath(rewards ? "rewards.png" : "payments.png"));
  await body.locator('[data-stat="actor"]').selectOption(actorId, { timeout: 10000 });
  await expect(amounts).toContainText(rewards ? /4 (Gold|gp)/ : /10 (Gold|gp)/);
}

export async function capture(page, name, width = 594) {
  const panel = root(page).locator("xpath=ancestor::*[@data-manager-panel]");
  if (await panel.count()) return compareWidth(panel, test.info(), width, 1, name);
  await page.setViewportSize({ width: 1200, height: 1450 });
  await resize(root(page), width);
  await captureUI(page, test.info(), name);
  await root(page)
    .locator("xpath=ancestor::dialog")
    .screenshot({ path: test.info().outputPath(name + ".png") });
}

export async function inspectProxy(gm) {
  const approvals = root(gm).locator("[data-approvals]");
  await approvals.click();
  const proxy = action(root(gm), "proxy");
  await expect(proxy).toBeFocused();
  await proxy.press("Escape");
  await expect(approvals).toBeFocused();
  await expect(proxy).toBeHidden();
  await approvals.click();
  await expect(proxy).toHaveText(/Bystander/);
  await proxy.click();
  await expect(action(root(gm), "approveFor")).toBeFocused();
  await root(gm).locator("[data-proxy-cancel]").click();
  await expect(approvals).toBeFocused();
  await approvals.click();
  await proxy.click();
  await expect(root(gm).locator("[data-approved]")).toHaveCount(1);
  await expect(
    gm.locator("#notifications").getByText("Shared quote sent.", { exact: true }),
  ).toBeHidden();
  await capture(gm, "offline-approval");
}
