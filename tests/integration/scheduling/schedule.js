import { sizeComposePane } from "../helpers/compose-pane.js";
import { expect } from "@playwright/test";

export async function selectGregorianCalendar(gm) {
  await gm.waitForFunction(() => globalThis.CALENDARIA?.api.getActiveCalendar());

  const selected = await gm.evaluate(() =>
    globalThis.CALENDARIA.api.setActiveCalendar("gregorian"),
  );

  expect(selected).toBe(true);
  await expect
    .poll(() => gm.evaluate(() => game.modules.get("adventurers-ledger").api.getGameTime()))
    .toMatchObject({ providerId: "adventurers-ledger:calendaria", calendarId: "gregorian" });
}

export async function checkPresets(panel) {
  for (const name of [
    "Hourly",
    "Daily",
    "Weekdays",
    "Weekly",
    "Monthly",
    "Month start",
    "Month end",
  ]) {
    await panel.getByRole("radio", { name, exact: true }).check();
    await expect(panel.locator("[data-schedule-summary]")).toContainText("Upcoming invoices");
  }
}

export async function checkCustom(panel) {
  await panel.getByRole("radio", { name: "Custom", exact: true }).check();

  const first = panel.locator("[data-date=first] input");
  const next = panel.locator("[data-date=second] input");

  await first.fill("5000-03-04");
  await next.fill("5000-03-04");
  await expect(panel.locator("[data-schedule-summary]")).toContainText("next date must follow");
  await next.fill("5000-03-18");
  await expect(panel.locator("[data-schedule-summary]")).toContainText("Every 2 weeks");
  await panel.getByRole("button", { name: "First invoice date" }).click();
  await panel.locator(".invoices-world-date-wheel").press("Escape");
  await expect(panel.getByRole("button", { name: "First invoice date" })).toBeFocused();
  await panel.getByRole("radio", { name: "Send now" }).check();
  await expect(next).toBeHidden();
  await panel.getByRole("radio", { name: "Recurring", exact: true }).check();
  await expect(next).toHaveValue("5000-03-18");
}

export async function captureSchedule(app, width, name, info) {
  await sizeComposePane(app, width);
  await app.locator("[data-transaction]").screenshot({ path: info.outputPath(name + ".png") });
}
