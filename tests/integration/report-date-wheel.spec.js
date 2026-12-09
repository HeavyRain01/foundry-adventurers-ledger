import { expect, test } from "./helpers/world.js";
import { history } from "./helpers/invoice.js";
import { openManager } from "./helpers/manager.js";

async function rangeEditor(panel, width) {
  await panel.evaluate((node, px) => {
    Object.assign(node.style, {
      width: px + "px",
      minWidth: px + "px",
      padding: "0",
      boxSizing: "content-box",
    });
  }, width);
  await panel.getByLabel("Date range", { exact: true }).selectOption("custom");
  return panel.getByRole("dialog", { name: "Custom date range" });
}

async function wheelTest(editor, field, initial, info) {
  const input = editor.getByLabel(field, { exact: true });
  await input.fill(initial);
  const opener = editor.getByRole("button", { name: "Choose " + field + " date" });
  await opener.click();
  const wheel = editor.page().getByRole("dialog", { name: "Choose " + field + " date" });
  await expect(wheel.getByRole("spinbutton", { name: "Year" })).toBeFocused();
  const month = wheel.getByRole("spinbutton", { name: "Month" });
  await month.focus();
  await editor.page().screenshot({ path: info.outputPath("wheel-host.png") });
  await month.press("ArrowDown");
  await expect(wheel.getByRole("spinbutton", { name: "Day" })).toHaveAttribute(
    "aria-valuenow",
    "29",
  );
  await wheel.getByRole("button", { name: "Done" }).click();
  await expect(opener).toBeFocused();
  await expect(input).toHaveValue(/29/);
  await opener.click();
  await wheel.getByRole("spinbutton", { name: "Year" }).press("ArrowDown");
  await expect(wheel.getByRole("spinbutton", { name: "Day" })).toHaveAttribute(
    "aria-valuenow",
    "28",
  );
  await wheel.getByRole("spinbutton", { name: "Day" }).press("Escape");
  await expect(input).toHaveValue(/29/);
  await expect(opener).toBeFocused();
}

async function captureWheel(editor, field, date, info, name, keyboard) {
  await editor.page().setViewportSize({ width: 1600, height: 1400 });
  await editor.getByLabel(field, { exact: true }).fill(date);
  await editor.getByRole("button", { name: "Choose " + field + " date" }).click();
  const wheel = editor.page().getByRole("dialog", { name: "Choose " + field + " date" });
  if (keyboard) await wheel.getByRole("spinbutton", { name: "Year" }).press("Tab");
  const host = editor
    .page()
    .locator(".invoices-history:has(dialog[open]), .invoices-statistics:has(dialog[open])");
  const height = field === "Through" ? 972 : keyboard ? 680 : 570;
  await host.evaluate((node, pixels) => {
    node.style.minHeight = pixels + "px";
  }, height);
  await host.screenshot({
    path: info.outputPath(name + ".png"),
    style:
      '#notifications, #tooltip, .invoices-player-ledger [data-manager-panel="statistics"] { visibility: hidden; }',
  });
  await wheel.getByRole("button", { name: "Cancel" }).click();
}

test("real-world History wheel clamps leap dates on a narrow pane", async ({ world }, info) => {
  const page = world.gm;
  await page.evaluate(() =>
    game.settings.set("adventurers-ledger", "gameTimeProvider", "disabled"),
  );
  const panel = await history(page);
  const editor = await rangeEditor(panel, 412);
  await captureWheel(editor, "From", "1722-03-12", info, "history-narrow", true);
  await wheelTest(editor, "From", "2024-01-31", info);
  await editor.getByLabel("Through", { exact: true }).fill("2024-02-29");
  await editor.getByRole("button", { name: "Apply" }).click();
  await expect(panel.getByLabel("Date range")).toHaveValue("applied");
});

test("D&D world calendar wheel edits Statistics Through", async ({ world }, info) => {
  const page = world.gm;
  await page.evaluate(async () => {
    await game.settings.set("dnd5e", "calendar", "gregorian");
    await game.settings.set("adventurers-ledger", "gameTimeProvider", "adventurers-ledger:dnd5e");
  });
  await page.reload();
  await page.waitForFunction(() => game.ready && canvas.ready);
  const ledger = await openManager(page);
  await ledger.getByRole("button", { name: "Statistics", exact: true }).click();
  const editor = await rangeEditor(ledger.locator('[data-manager-panel="statistics"]'), 828);
  await captureWheel(editor, "Through", "19 September 1722", info, "statistics", false);
  // Foundry 14.369's simplified Gregorian clock displays 2023 as a leap year.
  await wheelTest(editor, "Through", "31 January 2023", info);
  await editor.getByRole("button", { name: "Cancel" }).click();
});

test("player can scroll, drag and tap a History date independently", async ({ world }, info) => {
  await world.gm.evaluate(() =>
    game.settings.set("adventurers-ledger", "gameTimeProvider", "disabled"),
  );
  const page = await world.open("Payer");
  const editor = await rangeEditor(await history(page), 828);
  await captureWheel(editor, "From", "1722-03-12", info, "history-wide", false);
  await editor.getByRole("button", { name: "Choose From date" }).click();
  const wheel = page.getByRole("dialog", { name: "Choose From date" });
  const day = wheel.getByRole("spinbutton", { name: "Day", exact: true });
  await day.hover();
  await page.mouse.wheel(0, 120);
  await expect(day).toHaveAttribute("aria-valuenow", "13");
  await page.mouse.wheel(0, -120);
  await expect(day).toHaveAttribute("aria-valuenow", "12");
  await day.getByText("13", { exact: true }).click();
  await expect(day).toHaveAttribute("aria-valuenow", "13");
  const rect = await day.boundingBox();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + 96);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + 62, { steps: 3 });
  await page.mouse.up();
  await expect(day).toHaveAttribute("aria-valuenow", "14");
  await wheel.getByRole("button", { name: "Done" }).click();
  await expect(editor.getByLabel("From", { exact: true })).toHaveValue("1722-03-14");
});

test("registered monthless provider offers ordinal days and preserves world time", async ({
  world,
}) => {
  const page = world.gm;
  const clock = await registerOrdinal(page);
  const editor = await rangeEditor(await history(page), 828);
  await editor.getByRole("button", { name: "Choose From date" }).click();
  const wheel = editor.page().getByRole("dialog", { name: "Choose From date" });
  await expect(wheel.getByRole("spinbutton")).toHaveCount(2);
  const day = wheel.getByRole("spinbutton", { name: "Day of year" });
  await expect(day).toHaveAttribute("aria-valuemax", "360");
  const value = Number(await day.getAttribute("aria-valuenow"));
  await day.press("ArrowUp");
  await wheel.getByRole("button", { name: "Done" }).click();
  await expect(editor.getByLabel("From", { exact: true })).toHaveValue(value - 1 + " Cycle 9");
  expect(await page.evaluate(() => game.time.worldTime)).toBe(clock);
});

function registerOrdinal(page) {
  return page.evaluate(async () => {
    const calendar = {
      monthless: true,
      weekLength: 5,
      months: () => ["Cycle"],
      now: () => 3600,
      eventTime: (e) => e.worldSeconds,
      at: (year, month, day) => year * 360 + day - 1,
      addDays: (t, d) => t + d,
      parts: (t) => ({
        year: Math.floor(t / 360),
        month: 1,
        day: (((t % 360) + 360) % 360) + 1,
        weekday: 0,
      }),
    };
    game.modules.get("adventurers-ledger").api.registerGameTimeProvider({
      id: "fixture:ordinal",
      label: "Ordinal",
      capture: () => ({ calendarId: "cycle", calendarLabel: "Cycle", display: "Cycle" }),
      reportingCalendar: () => calendar,
    });
    await game.settings.set("adventurers-ledger", "gameTimeProvider", "fixture:ordinal");
    return game.time.worldTime;
  });
}

test("a capture-only or missing provider cannot open a date wheel", async ({ world }) => {
  const page = world.gm;
  await page.evaluate(async () => {
    game.modules.get("adventurers-ledger").api.registerGameTimeProvider({
      id: "fixture:capture",
      label: "Capture only",
      capture: () => ({ calendarId: "bells", calendarLabel: "Bells", display: "Noon" }),
    });
    await game.settings.set("adventurers-ledger", "gameTimeProvider", "fixture:capture");
  });
  for (const id of ["fixture:capture", "fixture:missing"]) {
    await page.evaluate(
      (provider) => game.settings.set("adventurers-ledger", "gameTimeProvider", provider),
      id,
    );
    const panel = await history(page);
    await expect(panel.locator('select[name="range"] option[value="custom"]')).toBeDisabled();
    await expect(panel.getByRole("spinbutton")).toHaveCount(0);
  }
});
