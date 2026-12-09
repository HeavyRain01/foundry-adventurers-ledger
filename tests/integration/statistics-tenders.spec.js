import { expect, test } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { openManager } from "./helpers/manager.js";
import {
  captureStatistics,
  openStatisticsPlayer,
  recordsFor,
  seedStatistics,
} from "./helpers/statistics.js";

import { sources, rankedRecords } from "./helpers/statistics-tenders.js";
import { chooseDisplay } from "./helpers/conversion.js";

async function playerFilters(stats, id) {
  await stats.getByLabel("Rewards", { exact: true }).check();
  await stats.locator('[data-stat="actor"]').selectOption(id);
  await stats.getByLabel("Date range").selectOption("custom");
  const editor = stats.getByRole("dialog", { name: "Custom date range" });
  const through = await editor.getByLabel("Through", { exact: true }).inputValue();
  const start = new Date(through + "T12:00:00Z");
  start.setUTCDate(start.getUTCDate() - 13);
  await editor.getByLabel("From", { exact: true }).fill(start.toISOString().slice(0, 10));
  await editor.getByRole("button", { name: "Apply" }).click();
}
async function report(page, width) {
  await page.setViewportSize({ width: 1440, height: 1680 });
  const ledger = await openManager(page);
  if (width === 828) await ledger.getByRole("button", { name: "Statistics", exact: true }).click();
  const stats = ledger.locator(".invoices-statistics");
  await stats.evaluate((element, w) => {
    const host = element.closest("[data-manager-panel]");
    host.style.cssText +=
      ";box-sizing:content-box;padding:0;width:" + w + "px;min-width:" + w + "px";
  }, width);
  await expect.poll(async () => Math.round((await stats.boundingBox())?.width ?? 0)).toBe(width);
  await expect(stats.locator(".invoices-tender-totals li")).toHaveCount(8);
  await chooseDisplay(stats, "Separate currencies");
  return stats;
}

async function exercise(stats, width, info) {
  const total = stats.locator(".invoices-tender-totals");
  await expect(total.locator("li")).toHaveCount(11);
  const other = total.getByRole("button", { name: /Other/ });
  await expect(other).toContainText(width === 828 ? "1,767" : "843");
  const chest = 'img[src="icons/svg/chest.svg"][alt=""]';
  await other.locator(chest).click();
  const captions = "[data-tender-toggle], [data-report-panel]:not([data-report-panel=totals])";
  await expect(stats.locator(captions).locator(chest)).toHaveCount(4);
  const timeline = stats.locator(".invoices-payment-timeline");
  await expect(timeline.locator("header p")).toHaveText("Other");
  await expect(stats.locator("[data-filter-count]")).toHaveText("1 matching transaction");
  await expect(timeline.locator("li span").last()).toHaveText(width === 828 ? "1,767" : "843");
  await captureStatistics(stats, info.outputPath("other-" + width + ".png"));
  await stats.locator("[data-tender-toggle]").click();
  const menu = stats.locator("[data-tender-menu]");
  await expect(
    menu.getByRole("button", { name: "Other", exact: true }).locator(chest),
  ).toBeVisible();
  await expect(menu.locator("[data-select-tender]:visible")).toHaveCount(12);
  await menu.getByRole("button", { name: "Reset", exact: true }).press("Enter");
  await expect(timeline.locator("header p")).toHaveText("All tenders");
  await expect(stats.locator("[data-filter-count]")).toHaveText("11 matching transactions");
  await expect(timeline.locator("li span").last()).toHaveText(width === 828 ? "3,919" : "2,071");
  await expect(stats.locator("[data-tender-toggle]")).toBeFocused();
  await captureStatistics(stats, info.outputPath("reset-" + width + ".png"));
  await stats.locator("[data-tender-toggle]").click();
  await menu.getByRole("button", { name: "Gold", exact: true }).click();
  await exerciseSearch(stats, width, info);
}

async function exerciseSearch(stats, width, info) {
  await captureFilters(stats, width, info);
  const timeline = stats.locator(".invoices-payment-timeline");
  const search = stats.getByRole("searchbox");
  const count = await stats.locator("[data-filter-count]").textContent();
  await search.fill("quartz");
  await expect(stats.locator("[data-filter-count]")).toHaveText(count);
  await expect(stats.getByText("No matching tenders")).toBeVisible();
  await search.fill("seal");
  await captureStatistics(stats, info.outputPath("search-" + width + ".png"));
  const result = stats.getByRole("button", { name: "Seal · Guild", exact: true });
  await expect(result).toBeVisible();
  await expect(
    stats.getByRole("button", { name: "Open Seal · Guild", exact: true }).last(),
  ).toBeVisible();
  await result.press("Enter");
  await expect(stats.locator("[data-tender-toggle]")).toBeFocused();
  await expect(timeline.locator("header p")).toHaveText("Seal · Guild");
}

test("GM and player can chart Other, search either side of the cutoff and open permitted sources", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const seed = await seedActor(gm, { shared: true });
  const player = await openStatisticsPlayer(gm, open);
  await gm.evaluate(async (id) => {
    await game.actors.get(id).update({ name: "Mira" });
    await game.settings.set("adventurers-ledger", "gameTimeProvider", "disabled");
  }, seed.actorId);
  const ids = await gm.evaluate(sources);
  await gm.evaluate(seedStatistics, rankedRecords(seed, ids));
  const second = await seedActor(gm);
  await gm.evaluate(seedStatistics, [
    {
      snapshot: recordsFor(second, 0)[0].snapshot,
      payments: [{ day: -40, amounts: [1, 0], timestamp: 1 }],
    },
  ]);
  const stats = await report(gm, 828);
  await exercise(stats, 828, info);
  const personal = await report(player, 412);
  await playerFilters(personal, seed.actorId);
  await exercise(personal, 412, info);
  await checkPermission(gm, player, personal, ids[5]);
});

async function checkPermission(gm, player, personal, uuid) {
  await personal.getByRole("searchbox").fill("Seal");
  await personal.getByRole("button", { name: "Open Seal · Guild", exact: true }).last().click();
  const sheet = player.locator(".application.sheet.item").last();
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Close Window" }).click();
  await expect(
    personal.getByRole("button", { name: "Open Seal · Guild", exact: true }).last(),
  ).toBeFocused();
  await gm.evaluate(
    (uuid) =>
      foundry.utils.fromUuid(uuid).then((item) => item.update({ ownership: { default: 0 } })),
    uuid,
  );
  const stale = personal.getByRole("button", { name: "Open Seal · Guild", exact: true }).last();
  if (await stale.isVisible()) await stale.click();
  await expect(sheet).toBeHidden();
  await personal.getByRole("searchbox").fill("Gold");
  await expect(personal.getByRole("button", { name: "Gold", exact: true })).toBeVisible();
}

async function checkFilterOrder(block, width) {
  const controls = block.locator(".invoices-filter-block__controls");
  const order = await controls
    .locator(
      '[data-stat="range"], [data-tender-picker], [data-report-display], [role="radiogroup"], [data-stat="user"], [data-stat="actor"]',
    )
    .evaluateAll((nodes) =>
      nodes.map(
        (node) => node.dataset.stat ?? node.getAttribute("role") ?? Object.keys(node.dataset)[0],
      ),
    );
  expect(order).toEqual([
    "range",
    "tenderPicker",
    "reportDisplay",
    "radiogroup",
    ...(width === 828 ? ["user"] : []),
    "actor",
  ]);
  await expect(controls.getByRole("combobox", { name: "Actor", exact: true })).toBeVisible();
  await expect(controls.locator("[data-history-link]:not([data-tender-reference])")).toHaveCount(0);
}

async function captureFilters(stats, width, info) {
  const block = stats.locator(".invoices-filter-block");
  await checkFilterOrder(block, width);
  if (width === 828) {
    const range = await block.getByLabel("Date range").boundingBox();
    const search = await block.getByRole("searchbox").boundingBox();
    expect(Math.abs(range.y - search.y)).toBeLessThan(2);
    const display = await block.locator("[data-report-display]").boundingBox();
    expect(display.y).toBeLessThan(range.y + range.height);
  } else {
    const mode = await block.getByRole("radiogroup").boundingBox();
    const actor = await block.locator('[data-stat="actor"]').boundingBox();
    expect(actor.y).toBeLessThan(mode.y + mode.height);
    expect(actor.x).toBeGreaterThanOrEqual(mode.x + mode.width);
  }
  await block.screenshot({
    path: info.outputPath("filters-" + width + ".png"),
    style: "#notifications, #tooltip { visibility: hidden; }",
  });
}
