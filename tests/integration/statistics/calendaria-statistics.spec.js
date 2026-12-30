import { expect, test } from "../helpers/world.js";
import { seedActor } from "../helpers/invoice.js";
import { openManager } from "../helpers/manager.js";
import { recordsFor, seedStatistics, captureStatistics } from "../helpers/statistics.js";

test.use({ withCalendaria: true });
test.skip(
  !process.env.E2E_FOUNDRY_CALENDARIA || !process.env.E2E_FOUNDRY_ATLAS,
  "Requires Calendaria and Atlas.",
);

async function calendarPane(page, width) {
  const ledger = await openManager(page);
  await ledger.getByRole("button", { name: "Statistics", exact: true }).click();
  const pane = ledger.locator('[data-manager-panel="statistics"]');
  await pane.evaluate((element, pixels) => {
    element.style.cssText += `;box-sizing:content-box;width:${pixels}px;min-width:${pixels}px;padding:0`;
  }, width);
  return pane.locator(".invoices-statistics");
}

test("month names are visible on monthly and weekly timeline ticks", async ({ world }, info) => {
  const page = world.gm;
  await page.evaluate(() => globalThis.CALENDARIA.api.setActiveCalendar("gregorian"));
  const actor = await seedActor(page);
  await page.evaluate(seedStatistics, recordsFor(actor, 0));
  const pane = await calendarPane(page, 828);
  const ticks = pane.locator(".invoices-payment-timeline__plot small");
  await pane.getByLabel("Date range").selectOption("month");
  await pane.getByLabel("Interval").selectOption("month");
  await expect(ticks).toHaveText(["Oct", "Nov", "Dec", "Jan"]);
  await captureStatistics(
    pane.locator(".invoices-payment-timeline"),
    info.outputPath("monthly-axis.png"),
  );
  await pane.getByLabel("Date range").selectOption("week");
  await pane.getByLabel("Interval").selectOption("week");
  await expect(ticks).toHaveCount(5);
  await expect(ticks.first()).toHaveText("30 Nov");
  await expect(ticks.last()).toHaveText("28 Dec");
  await captureStatistics(
    pane.locator(".invoices-payment-timeline"),
    info.outputPath("weekly-axis.png"),
  );
});

async function checkPickerAlignment(dialog) {
  for (const label of ["From", "Through"]) {
    const input = await dialog.getByLabel(label, { exact: true }).boundingBox();
    const opener = dialog.getByRole("button", { name: "Choose " + label + " date" });
    const button = await opener.boundingBox();
    const icon = await opener.locator("i").boundingBox();
    expect(button.height).toBe(input.height);
    expect(Math.abs(button.y - input.y)).toBeLessThan(1);
    expect(Math.abs(icon.x + icon.width / 2 - button.x - button.width / 2)).toBeLessThan(1);
    expect(Math.abs(icon.y + icon.height / 2 - button.y - button.height / 2)).toBeLessThan(1);
  }
}

test("Calendaria picker cancellation keeps the endpoint and the clock", async ({ world }, info) => {
  const page = world.gm;
  await page.evaluate(() => globalThis.CALENDARIA.api.setActiveCalendar("harptos"));
  const clock = await page.evaluate(() => game.time.worldTime);
  const pane = await calendarPane(page, 828);
  await pane.getByLabel("Date range").selectOption("custom");
  const dialog = pane.getByRole("dialog", { name: "Custom date range" });
  await checkPickerAlignment(dialog);
  await dialog.screenshot({ path: info.outputPath("date-field-alignment.png") });
  const from = dialog.getByLabel("From", { exact: true });
  const original = await from.inputValue();
  await dialog.getByRole("button", { name: "Choose From date" }).click();
  const picker = page.getByRole("dialog", { name: "Choose From date", exact: true });
  await expect(picker.getByRole("spinbutton", { name: "Month" })).toBeVisible();
  await picker.getByRole("spinbutton", { name: "Year" }).press("ArrowDown");
  await picker.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog.getByRole("button", { name: "Choose From date" })).toBeFocused();
  await expect(from).toHaveValue(original);
  await dialog.getByRole("button", { name: "Choose From date" }).click();
  await picker.getByRole("spinbutton", { name: "Year" }).press("ArrowUp");
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(from).not.toHaveValue(original);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(pane.getByLabel("Date range")).toHaveValue("day");
  expect(await page.evaluate(() => game.time.worldTime)).toBe(clock);
});
