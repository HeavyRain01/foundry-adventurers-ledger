import { seedActor } from "../helpers/invoice.js";
import { openManager } from "../helpers/manager.js";
import { expect, test } from "../helpers/world.js";

import {
  recordsFor,
  seedStatistics,
  captureStatistics,
  openStatisticsPlayer,
} from "../helpers/statistics.js";

async function sizePane(panel, width) {
  await panel.evaluate((host, paneWidth) => {
    host.style.boxSizing = "content-box";
    host.style.width = paneWidth + "px";
    host.style.minWidth = paneWidth + "px";
    host.style.padding = "0";
  }, width);
}

async function checkPane(page, width, total, info) {
  await page.setViewportSize({ width: 1440, height: 1680 });
  const ledger = await openManager(page);
  await ledger.locator("[data-pane-controls]:visible [value=statistics]").first().click();
  const panel = ledger.locator('[data-manager-panel="statistics"]');
  const body = panel.locator(".invoices-statistics");
  await expect(body.locator(".invoices-tender-totals")).toContainText(total + " Gold");
  await expect(body.locator(".invoices-category-share li")).toHaveCount(4);
  await expect(body.locator(".invoices-category-share li").first()).toContainText(
    width === 828 ? "42.86%" : "41.67%",
  );
  await sizePane(panel, width);
  await expect.poll(async () => Math.round((await body.boundingBox())?.width ?? 0)).toBe(width);
  const currency = body.locator("[data-display-toggle]");
  await expect
    .poll(() => currency.evaluate((button) => button.scrollHeight - button.clientHeight))
    .toBeLessThan(2);
  const notices = page.locator("#notifications .notification");
  await notices.evaluateAll((rows) => rows.forEach((row) => row.click()));
  await expect(notices).toHaveCount(0);
  await captureStatistics(body, info.outputPath("statistics-" + width + ".png"));
  await body.getByLabel("Interval").selectOption("month");
  await expect(body.getByLabel("Interval")).toBeFocused();
  await expect(body.locator(".invoices-tender-totals")).toContainText(total + " Gold");
  return body;
}

test("Statistics reconciles categories and isolates a shared Actor at both pane widths", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const seed = await seedActor(gm, { shared: true });
  const payer = await openStatisticsPlayer(gm, open);
  await gm.evaluate(seedStatistics, [...recordsFor(seed, 0), ...recordsFor(seed, 1)]);
  const collections = await checkPane(gm, 828, 42, info);
  await collections.getByLabel("Group by", { exact: true }).selectOption("user");
  await expect(collections.locator(".invoices-payment-breakdown li")).toHaveCount(2);
  await collections.getByLabel("Rewards", { exact: true }).check();
  await expect(collections.locator(".invoices-tender-totals")).toContainText("20 Gold");
  await collections.locator('[data-stat="user"]').selectOption(seed.payerId);
  await collections.locator('[data-stat="actor"]').selectOption(seed.actorId);
  await expect(collections.locator(".invoices-tender-totals")).toContainText("10 Gold");
  await expect(
    collections.locator('[data-stat="group"] option:is([value="actor"], [value="user"])'),
  ).toHaveCount(0);
  await expect(collections.getByRole("button", { name: "Open Cora" })).toHaveCount(0);
  await captureStatistics(collections, info.outputPath("scoped-rewards-828.png"));
  const spending = await checkPane(payer, 412, 24, info);
  await spending.getByLabel("Rewards", { exact: true }).check();
  await expect(spending.locator(".invoices-tender-totals")).toContainText("10 Gold");
  await expect(spending.locator("[data-history-link]")).toHaveCount(0);
  await captureStatistics(spending, info.outputPath("player-rewards-412.png"));
  await expect(
    spending.locator('[data-stat="group"] option:is([value="actor"], [value="user"])'),
  ).toHaveCount(0);
});

test("Category color survives Save and discards a cancelled draft", async ({ world }, info) => {
  const gm = world.gm;
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "Categories", exact: true }).click();
  const pane = ledger.locator('[data-manager-panel="categories"]');
  await pane.getByRole("button", { name: "New Category" }).click();
  const form = pane.locator(".invoices-category-editor");
  const picker = form.locator('[name="color"]');
  await expect(picker).toHaveValue(/^#[0-9a-f]{6}$/);
  await form.getByLabel("Name").fill("Voyages");
  await picker.fill("#428cee");
  await expect(form.locator("output")).toHaveText("Voyages");
  await expect(form.locator("[data-color-value]")).toHaveText("#428CEE");
  await form.evaluate((element) => {
    element.style.width = "594px";
    element.style.maxWidth = "100%";
  });
  await form.screenshot({ path: info.outputPath("category-color-594.png") });
  await form.getByRole("button", { name: "Create Category" }).click();
  await pane.getByRole("button", { name: "Edit Voyages" }).click();
  await expect(picker).toHaveValue("#428cee");
  await picker.fill("#ab9ae8");
  await form.getByRole("button", { name: "Cancel", exact: true }).click();
  await gm.getByRole("button", { name: "Discard changes" }).click();
  await pane.locator("[data-card-collection]").click();
  const card = pane.locator("[data-category-card]").filter({ hasText: "Voyages" });
  await expect(card).toHaveCSS("--category-color", "#428cee");
  await expect(card).toHaveCSS("background-image", /linear-gradient/);
});

async function seedHistoricalActor(gm, open) {
  const first = await seedActor(gm);
  const second = await seedActor(gm);
  const payer = await openStatisticsPlayer(gm, open);
  const extra = recordsFor(second, 0).slice(0, 1);
  extra[0].snapshot.actorName = "Retired courier";
  extra[0].snapshot.rewards = [];
  await gm.evaluate(seedStatistics, [...recordsFor(first, 0), ...extra]);
  await gm.evaluate(
    ({ actorId, payerId }) =>
      game.actors
        .get(actorId)
        .update({ ["ownership." + payerId]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER }),
    second,
  );
  await expect
    .poll(() => payer.evaluate((id) => game.actors.get(id)?.isOwner, second.actorId))
    .toBe(false);
  return { first, second, payer };
}

test("player Actor scope survives empty rewards and follows current ownership", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const { first, second, payer } = await seedHistoricalActor(gm, open);
  const ledger = await openManager(payer);
  await ledger.locator("[data-pane-controls]:visible [value=statistics]").first().click();
  const panel = ledger.locator('[data-manager-panel="statistics"]');
  const stats = panel.locator(".invoices-statistics");
  await stats.locator('[data-stat="actor"]').selectOption(second.actorId);
  await stats.getByLabel("Rewards", { exact: true }).check();
  await expect(stats.getByText("No rewards received in this period")).toBeVisible();
  await expect(stats.locator('[data-stat="actor"]')).toHaveValue(second.actorId);
  await expect(stats.getByRole("button", { name: /Open / })).toHaveCount(0);
  await stats.locator('[data-stat="actor"]').selectOption(first.actorId);
  await expect(stats.locator(".invoices-tender-totals")).toContainText("10 Gold");
  await expect(
    stats.getByLabel("Group by", { exact: true }).locator('option[value="actor"]'),
  ).toHaveCount(0);
  await sizePane(panel, 412);
  await captureStatistics(stats, info.outputPath("scoped-player-rewards-412.png"));
  await expect(stats.getByRole("button", { name: "Open Cora" })).toHaveCount(0);
  await expect(stats.getByRole("combobox", { name: "Actor", exact: true })).toHaveValue(
    first.actorId,
  );
});
