import { expect, test } from "../helpers/world.js";
import { capturePane } from "../helpers/history-pane.js";

export async function inspectReminderTrigger(panel, width) {
  const actions = panel.locator(".invoices-history-heading .invoices-history-record__actions");
  const reminder = actions.locator(".invoices-reminder-trigger");
  const copy = actions.locator("[data-copy-transaction]");

  await panel.page().mouse.move(0, 0);
  await capturePane(panel, width, test.info(), "reminder-header-" + width);
  await expect(reminder).toHaveAccessibleName("Send reminder");
  await expect(copy).toHaveAccessibleName("Copy to Compose");
  await expect(reminder.locator(".fa-bell[aria-hidden=true]")).toBeVisible();
  await expect(copy.locator(".fa-copy[aria-hidden=true]")).toBeVisible();
  for (const button of [reminder, copy]) await inspectButton(button);

  const first = await reminder.boundingBox();
  const second = await copy.boundingBox();

  // The label may exceed the 168px minimum with the host's system font.
  const row = await actions.boundingBox();

  for (const box of [first, second]) {
    expect(box.x).toBeGreaterThanOrEqual(row.x);
    expect(box.x + box.width).toBeLessThanOrEqual(row.x + row.width);
  }
  expect(first.y === second.y).toBe(width > 460);
  await reminder.focus();
  await reminder.press("Tab");
  await expect(copy).toBeFocused();
  await expect(copy).toHaveCSS("outline-style", "solid");
  await copy.press("Shift+Tab");
  await expect(reminder).toBeFocused();
  await expect(reminder).toHaveCSS("outline-style", "solid");
  await actions.screenshot({ path: test.info().outputPath("reminder-focus-" + width + ".png") });
}

async function inspectButton(button) {
  await expect(button).toHaveCSS("background-color", "rgb(68, 51, 31)");

  const bounds = await button.boundingBox();

  expect(bounds.height).toBeGreaterThanOrEqual(40);
  expect(bounds.width).toBeGreaterThanOrEqual(168);
  await button.hover();
  await expect(button).toHaveCSS("background-color", "rgb(96, 67, 31)");
  await button.page().mouse.move(0, 0);
}
