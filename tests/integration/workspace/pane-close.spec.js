import {
  closeLedger,
  openLedger,
  openManager,
  saveStartupLayout,
  splitPlayerReports,
} from "../helpers/manager.js";
import { expect, test } from "../helpers/world.js";

async function columns(ledger, name) {
  const menu = ledger.getByLabel("Layouts", { exact: true });
  await menu.click();
  await ledger.getByRole("button", { name, exact: true }).click();
}

async function setWorkspaceWidth(page, ledger, width) {
  const chromeWidth = await ledger.locator(".invoices-stage").evaluate((stage) => {
    const style = getComputedStyle(stage);
    return (
      innerWidth -
      stage.clientWidth +
      parseFloat(style.paddingLeft) +
      parseFloat(style.paddingRight)
    );
  });
  await page.setViewportSize({ width: Math.ceil(width + chromeWidth), height: 688 });
}

test("GM closes the middle pane and keeps the survivors in order", async ({ world }, info) => {
  const page = world.gm;
  await page.setViewportSize({ width: 1600, height: 900 });
  const ledger = await openManager(page);
  const close = ledger.locator("[data-pane-close]:visible");
  await expect(close).toHaveCount(0);
  await columns(ledger, "Three columns");
  await ledger.getByLabel("Pane 1 destination").locator('[value="catalog"]').click();
  await ledger.getByLabel("Pane 3 destination").locator('[value="places"]').click();
  await expect(close).toHaveCount(3);
  await ledger.getByLabel("Close pane 2", { exact: true }).press("Enter");
  await expect(close).toHaveCount(2);
  await expect(
    ledger.getByLabel("Pane 1 destination").locator("[aria-current=true]"),
  ).toHaveAttribute("value", "catalog");
  await expect(ledger.getByLabel("Pane 2 destination").locator('[value="places"]')).toBeFocused();
  await page.setViewportSize({ width: 1016, height: 650 });
  await ledger.screenshot({ path: info.outputPath("gm-close.png") });
  await page.setViewportSize({ width: 780, height: 650 });
  await expect(close).toHaveCount(0);
  await page.setViewportSize({ width: 1016, height: 650 });
  await ledger.getByLabel("Close pane 1", { exact: true }).click();
  await expect(close).toHaveCount(0);
  await expect(ledger.getByLabel("Pane 1 destination").locator('[value="places"]')).toBeFocused();
  await saveStartupLayout(ledger, "Places only");
  await closeLedger(page);
  await openLedger(page);
  await expect(ledger.locator('[data-manager-panel="places"]')).toBeVisible();
  await expect(close).toHaveCount(0);
});

test("Player closes either split pane and keeps the other destination", async ({ world }, info) => {
  const page = await world.open("Payer");
  const ledger = await openManager(page);
  await splitPlayerReports(ledger);
  await setWorkspaceWidth(page, ledger, 840);
  await expect(ledger.locator("[data-pane-close]:visible")).toHaveCount(2);
  await ledger.screenshot({ path: info.outputPath("player-close.png") });
  for (const [closed, survivor] of [
    [1, "statistics"],
    [2, "history"],
  ]) {
    await ledger.getByLabel("Close pane " + closed, { exact: true }).press("Space");
    await expect(ledger.locator("[data-pane-close]:visible")).toHaveCount(0);
    await expect(
      ledger.locator(`[data-pane-controls]:visible [value="${survivor}"]`),
    ).toBeFocused();
    await columns(ledger, "Two columns");
    if (closed === 1)
      await ledger
        .getByRole("button", { name: "Swap pane 1 with next pane", exact: true })
        .press("Enter");
  }
  await setWorkspaceWidth(page, ledger, 810);
  await expect(ledger.locator("[data-pane-close]:visible")).toHaveCount(0);
});
