import { closeLedger, openManager } from "./helpers/manager.js";
import { expect, test } from "./helpers/world.js";

async function columns(ledger, name) {
  const menu = ledger.getByLabel("Layouts", { exact: true });
  await menu.click();
  await ledger.getByRole("button", { name, exact: true }).click();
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
  await closeLedger(page);
  await openManager(page);
  await expect(ledger.locator('[data-manager-panel="places"]')).toBeVisible();
  await expect(close).toHaveCount(0);
});

test("Player closes either split pane and keeps the other destination", async ({ world }, info) => {
  const page = await world.open("Payer");
  const ledger = await openManager(page);
  await page.setViewportSize({ width: 840, height: 688 });
  await expect(ledger.locator("[data-pane-close]:visible")).toHaveCount(2);
  await ledger.screenshot({ path: info.outputPath("player-close.png") });
  for (const [closed, survivor] of [
    ["History", "statistics"],
    ["Statistics", "history"],
  ]) {
    await ledger.getByLabel("Close " + closed + " pane").press("Space");
    await expect(ledger.locator("[data-pane-close]:visible")).toHaveCount(0);
    await expect(ledger.locator(`[data-manager-panel="${survivor}"]`)).toBeFocused();
    await columns(ledger, "Two columns");
  }
  await page.setViewportSize({ width: 810, height: 688 });
  await expect(ledger.locator("[data-pane-close]:visible")).toHaveCount(0);
});
