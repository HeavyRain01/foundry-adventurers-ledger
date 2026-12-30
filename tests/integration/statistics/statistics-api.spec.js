import { seedActor } from "../helpers/invoice.js";
import { openStatisticsPlayer, recordsFor, seedStatistics } from "../helpers/statistics.js";
import { expect, test } from "../helpers/world.js";

function preferences() {
  return ["statisticsCurrencyDisplay", "statisticsPanelLayout"].map((key) =>
    game.user.getFlag("adventurers-ledger", key),
  );
}

async function checkDialog(page, isGM) {
  const before = await page.evaluate(preferences);
  const result = await page.evaluate(async () => {
    const app = await game.modules.get("adventurers-ledger").api.openStatistics();

    return { id: app.id, rendered: app.rendered };
  });

  expect(result).toEqual({ id: "adventurers-ledger-statistics", rendered: true });

  const dialog = page.locator(".invoices-personal-statistics");
  const totals = dialog.locator(".invoices-tender-totals");

  await expect(totals).toContainText(isGM ? "42 Gold" : "24 Gold");
  await expect(dialog.locator('[data-stat="user"]')).toHaveCount(isGM ? 1 : 0);
  await dialog.getByLabel("Rewards", { exact: true }).check();
  await expect(totals).toContainText(isGM ? "20 Gold" : "10 Gold");
  expect(await page.evaluate(preferences)).toEqual(before);

  const close = dialog.locator('[data-action="done"]');

  await close.scrollIntoViewIfNeeded();
  await expect(close).toBeInViewport();
  await close.click();
  await expect(dialog).toHaveCount(0);
}

test("openStatistics returns the rendered dialog and scopes both modes without saving preferences", async ({
  world,
}) => {
  const { gm, open } = world;
  const seed = await seedActor(gm, { shared: true });
  const player = await openStatisticsPlayer(gm, open);

  await gm.evaluate(seedStatistics, [...recordsFor(seed, 0), ...recordsFor(seed, 1)]);
  await checkDialog(gm, true);
  await checkDialog(player, false);
});
