import { expect, test } from "./world.js";
import { capturePane } from "./history-pane.js";

export async function inspectReminderTrigger(panel, width) {
  const button = panel.locator(".invoices-history-heading .invoices-reminder-trigger");
  const page = panel.page();
  await page.mouse.move(0, 0);
  await capturePane(panel, width, test.info(), "reminder-header-" + width);
  await expect(button).toHaveAccessibleName("Send reminder");
  await expect(button.locator(".fa-bell[aria-hidden=true]")).toBeVisible();
  await expect(button).toHaveCSS("background-color", "rgb(68, 51, 31)");
  const bounds = await button.boundingBox();
  expect(bounds.height).toBeGreaterThanOrEqual(40);
  expect(bounds.width).toBe(168);
  await button.hover();
  await expect(button).toHaveCSS("background-color", "rgb(96, 67, 31)");
  await button.screenshot({ path: test.info().outputPath("reminder-hover-" + width + ".png") });
  await page.mouse.move(0, 0);
  await button.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS("outline-style", "solid");
  await panel
    .locator(".invoices-history-heading")
    .screenshot({ path: test.info().outputPath("reminder-focus-" + width + ".png") });
}
