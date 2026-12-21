import { expect, test } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { openManager } from "./helpers/manager.js";
import {
  captureStatistics,
  openStatisticsPlayer,
  recordsFor,
  seedStatistics,
} from "./helpers/statistics.js";

import { sources, rankedRecords, captureFilters } from "./helpers/statistics-tenders.js";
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
  await page.setViewportSize({ width: 1440, height: 2060 });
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
  await page
    .locator("#notifications .notification")
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
  return stats;
}

async function exercise(stats, width, info) {
  const total = stats.locator(".invoices-tender-totals");
  const other = total.locator("[data-tender-more]");
  const extra = total.locator("[data-tender-extra]:visible");
  const amount = width === 828 ? "1,764" : "840";
  await expect(total.locator("li:visible")).toHaveCount(11);
  await expect(other).toHaveText("Other (2)");
  await other.press("Enter");
  await expect(extra).toHaveText([amount + " Seal · Guild", "3 Seal · Temple"]);
  await expect(other).toBeFocused();
  await other.press("Space");
  await expect(extra).toHaveCount(0);
  await resetTenders(stats, width, info, amount);
  await stats.locator("[data-tender-toggle]").click();
  await stats.locator("[data-open-other]").click();
  await expect(other).toBeFocused();
  await expect(other).toHaveAttribute("aria-expanded", "true");
  await expect(stats.locator("[data-filter-count]")).toHaveText("11 matching transactions");
  await captureStatistics(stats, info.outputPath("other-" + width + ".png"));
  await extra.first().getByRole("button").click();
  await expect(stats.locator("[data-filter-count]")).toHaveText("1 matching transaction");
  await expect(stats.locator(".invoices-payment-timeline header p")).toHaveText("Seal · Guild");
  await expect(stats.locator(".invoices-payment-timeline li span").last()).toHaveText(amount);
  await checkRankedLayout(stats, width, info);
  await exerciseSearch(stats, width, info);
}

async function checkRankedLayout(stats, width, info) {
  const list = stats.locator(".invoices-tender-totals ul");
  const columns = await list.evaluate(
    (element) => getComputedStyle(element).gridTemplateColumns.split(" ").length,
  );
  expect(columns).toBe(width === 828 ? 4 : 2);
  const label = stats.locator("[data-tender-toggle] span");
  expect(await label.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await captureStatistics(stats, info.outputPath("guild-" + width + ".png"));
}

async function selectGold(stats) {
  await stats.locator("[data-tender-toggle]").click();
  await stats
    .locator("[data-tender-menu]")
    .getByRole("button", { name: "Gold", exact: true })
    .click();
}

async function resetTenders(stats, width, info, amount) {
  await stats.locator("[data-tender-toggle]").click();
  const menu = stats.locator("[data-tender-menu]");
  await expect(menu.locator("[data-open-other]")).toHaveText("Other (2)");
  await expect(menu.locator("[data-select-tender]:visible")).toHaveCount(11);
  await menu.getByRole("button", { name: "Reset", exact: true }).press("Enter");
  await expect(stats.locator("[data-tender-toggle]")).toHaveText("All tenders");
  const timeline = stats.locator(".invoices-payment-timeline");
  await expect(timeline.locator("header p")).toHaveText("Gold");
  await expect(stats.locator("[data-filter-count]")).toHaveText("11 matching transactions");
  await expect(timeline.locator("li span").last()).toHaveText(amount);
  await expect(stats.locator("[data-tender-toggle]")).toBeFocused();
  await captureStatistics(stats, info.outputPath("reset-" + width + ".png"));
}

async function exerciseSearch(stats, width, info) {
  await selectGold(stats);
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

test("GM and player can expand Other, search either side of the cutoff and open permitted sources", async ({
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
