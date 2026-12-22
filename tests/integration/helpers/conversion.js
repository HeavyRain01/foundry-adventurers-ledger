import { openManager } from "./manager.js";
import { expect } from "./world.js";
export async function viewStatistics(page, width) {
  await page.setViewportSize({ width: 1440, height: 1700 });
  const ledger = await openManager(page);
  const navigation = ledger.getByRole("button", { name: /^(My statistics|Statistics)$/ }).first();
  if (await navigation.isVisible()) await navigation.click();
  const pane = ledger.locator('[data-manager-panel="statistics"]');
  await pane.evaluate((el, width) => {
    el.style.boxSizing = "content-box";
    el.style.width = width + "px";
    el.style.minWidth = width + "px";
    el.style.padding = "0";
  }, width);
  await page
    .locator("#notifications .notification")
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
  await expect(page.locator("#notifications .notification")).toHaveCount(0);
  return pane.locator(".invoices-statistics");
}

export async function chooseDisplay(view, name) {
  const toggle = view.locator("[data-display-toggle]");
  await toggle.click();
  await view.getByRole("button", { name, exact: true }).press("Enter");
  await expect(toggle).toBeFocused();
}
