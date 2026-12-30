import { expect, test } from "../helpers/world.js";
import { seedActor } from "../helpers/invoice.js";
import { openManager } from "../helpers/manager.js";
import {
  recordsFor,
  seedStatistics,
  captureStatistics,
  openStatisticsPlayer,
} from "../helpers/statistics.js";

function fortnight(seed) {
  const categories = recordsFor(seed, 0);
  const balances = [350, 245, 175, 70];
  const amounts = [24, 72, 24, 48, 72, 0, 24, 48, 96, 0, 144, 72, 48, 168];
  return amounts.flatMap((daily, index) =>
    categories.flatMap(({ snapshot }, category) => {
      const amount = Math.min(balances[category], daily);
      if (!amount) return [];
      balances[category] -= amount;
      daily -= amount;
      const rewards = [{ ...snapshot.lines[0], amount }];
      if (index === 0) rewards.push({ ...snapshot.lines[1], amount: 6 });
      const timestamp =
        index === 13 ? new Date(2021, 8, 20).getTime() - 1 : new Date(2021, 8, 6 + index).getTime();
      return [
        {
          snapshot: { ...snapshot, actorName: "Mira", rewards },
          payments: [{ day: 6, amounts: [1, 0], timestamp }],
        },
      ];
    }),
  );
}

async function seedFortnight(gm) {
  const seed = await seedActor(gm, { shared: true });
  const second = await seedActor(gm);
  await gm.evaluate((id) => game.actors.get(id).update({ name: "Mira" }), seed.actorId);
  await gm.evaluate(() => game.settings.set("adventurers-ledger", "gameTimeProvider", "disabled"));
  await gm.evaluate(seedStatistics, [
    ...fortnight(seed),
    ...recordsFor(seed, 1),
    ...recordsFor(second, 0),
  ]);
  return seed;
}

async function dates(stats, from, through) {
  await stats.getByLabel("Date range").selectOption("custom");
  const dialog = stats.getByRole("dialog", { name: "Custom date range" });
  await dialog.getByLabel("From", { exact: true }).fill(from);
  await dialog.getByLabel("Through", { exact: true }).fill(through);
  await dialog.getByRole("button", { name: "Apply" }).click();
  return dialog;
}

async function sizeAndCheck(stats, width, bars, info) {
  await stats.evaluate((root, pixels) => {
    const host = root.closest("[data-manager-panel]");
    host.style.cssText +=
      ";box-sizing:content-box;padding:0;width:" + pixels + "px;min-width:" + pixels + "px";
  }, width);
  await expect.poll(async () => Math.round((await stats.boundingBox())?.width ?? 0)).toBe(width);
  await expect(stats.locator(".invoices-payment-timeline__plot li")).toHaveCount(bars);
  await expect(stats.locator(".invoices-tender-totals")).toContainText("840 Gold");
  expect(
    await stats
      .locator("ol")
      .first()
      .evaluate((plot) => plot.scrollWidth <= plot.clientWidth),
  ).toBe(true);
  await captureStatistics(stats, info.outputPath("fortnight-" + width + ".png"));
  if (width === 412) await checkNarrowPan(stats, info);
}

async function checkNarrowPan(stats, info) {
  await stats.getByLabel("Interval").selectOption("day");
  const plot = stats.locator('[data-timeline-plot="day"]');
  await expect(plot.locator("li")).toHaveCount(14);
  await plot.evaluate((node) => {
    node.scrollLeft = node.scrollWidth;
  });
  await captureStatistics(stats, info.outputPath("fortnight-panned.png"));
}

async function checkFourWeekInterval(stats) {
  await dates(stats, "2021-08-23", "2021-09-19");
  const interval = stats.getByLabel("Interval");
  await expect(interval.locator("option:checked")).toContainText("Week");
  await interval.selectOption("day");
  const plot = stats.locator("[data-timeline-plot]");
  await expect(plot.locator("li")).toHaveCount(28);
  await expect(plot).toHaveAttribute("tabindex", "0");
  await plot.scrollIntoViewIfNeeded();
  const box = await plot.boundingBox();
  const mouse = stats.page().mouse;
  await mouse.move(box.x + 180, box.y + 50);
  await mouse.down();
  await mouse.move(box.x + 60, box.y + 50, { steps: 8 });
  await mouse.up();
  await expect.poll(() => plot.evaluate((node) => node.scrollLeft)).toBe(120);
  await plot.focus();
  await plot.press("ArrowRight");
  await expect.poll(() => plot.evaluate((node) => node.scrollLeft)).toBeGreaterThan(120);
  await interval.selectOption("auto");
}

test("player custom fortnight preserves scoped rewards as Auto resizes", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const page = await openStatisticsPlayer(gm, open);
  const seed = await seedFortnight(gm);
  await page.setViewportSize({ width: 1440, height: 1680 });
  const ledger = await openManager(page);
  await ledger.locator("[data-pane-controls]:visible [value=statistics]").first().click();
  const stats = ledger.locator(".invoices-statistics");
  const clock = await page.evaluate(() => game.time.worldTime);
  await stats.getByLabel("Rewards", { exact: true }).check();
  await stats.locator('[data-stat="actor"]').selectOption(seed.actorId);
  await dates(stats, "2021-09-06", "2021-09-19");
  await sizeAndCheck(stats, 828, 14, info);
  await checkFourWeekInterval(stats);
  await dates(stats, "2021-09-06", "2021-09-19");
  await sizeAndCheck(stats, 412, 2, info);
  const invalid = await dates(stats, "2021-09-19", "2021-09-06");
  await expect(invalid.getByText("Through must be on or after From.")).toBeVisible();
  await invalid.getByLabel("Through", { exact: true }).press("Escape");
  await expect(stats.getByLabel("Date range")).toBeFocused();
  await expect(stats.locator(".invoices-tender-totals")).toContainText("840 Gold");
  await dates(stats, "2021-09-19", "2021-09-19");
  await expect(stats.locator(".invoices-tender-totals")).toContainText("168 Gold");
  await dates(stats, "2021-09-20", "2021-09-20");
  await expect(stats.locator(".invoices-payment-empty-state")).toBeVisible();
  expect(await page.evaluate(() => game.time.worldTime)).toBe(clock);
});

test("dnd5e Lifetime holds its bounds across modes and validates typed calendar dates", async ({
  world,
}, info) => {
  const gm = world.gm;
  const seed = await seedActor(gm);
  const records = recordsFor(seed, 0);
  records[0].payments[0].day = -365 * 139;
  await gm.evaluate(seedStatistics, records);
  const clock = await gm.evaluate(() => game.time.worldTime);
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "Statistics", exact: true }).click();
  const pane = ledger.locator(".invoices-statistics");
  await pane.getByLabel("Date range").selectOption("lifetime");
  const caption = pane.locator(".invoices-payment-timeline footer");
  const lifetime = await caption.innerText();
  await pane.getByLabel("Rewards", { exact: true }).check();
  await expect(caption).toHaveText(lifetime);
  await expect(pane.getByLabel("Interval").locator("option:checked")).toContainText("years");
  await pane.getByLabel("Date range").selectOption("custom");
  const editor = pane.getByRole("dialog", { name: "Custom date range" });
  const from = editor.getByLabel("From", { exact: true });
  await from.fill("1492-03-99");
  await editor.getByRole("button", { name: "Apply" }).click();
  await expect(editor.getByText("Enter a valid day for this month.")).toBeVisible();
  await editor.screenshot({ path: info.outputPath("dnd5e-invalid.png") });
  await editor.getByRole("button", { name: "Cancel" }).click();
  await expect(pane.getByLabel("Date range")).toHaveValue("lifetime");
  expect(await gm.evaluate(() => game.time.worldTime)).toBe(clock);
});
