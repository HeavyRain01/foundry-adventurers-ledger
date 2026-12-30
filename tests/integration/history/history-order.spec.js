import { capturePane } from "../helpers/history-pane.js";
import { seedHistorySamples } from "../helpers/history-records.js";
import { seedActor, history } from "../helpers/invoice.js";
import { expect, test } from "../helpers/world.js";

test("History shows newer issues first while the game clock is paused", async ({ world }) => {
  const seed = await seedActor(world.gm, { shared: true });
  const payer = await world.open("Payer");

  await seedHistorySamples(world.gm, seed);

  const gmPanel = await history(world.gm);
  const personal = await history(payer);
  const shared = ["Guild courier delivery", "Stable and feed"];

  await expect(gmPanel.locator("[data-history-open]")).toHaveText([
    ...shared,
    "Scout’s bounty",
    "East bridge toll",
  ]);
  await expect(personal.locator("[data-history-open]")).toHaveText(shared);
});

test("History orders by issue clock and explains missing game dates", async ({ world }, info) => {
  const seed = await seedActor(world.gm, { shared: true });
  const payer = await world.open("Payer");

  await seedHistorySamples(world.gm, seed, { missingGameDates: true });

  const gmPanel = await history(world.gm);

  await expect(gmPanel.getByLabel("Sort by")).toHaveValue("game");
  await expect(gmPanel.locator("[data-filter-count]")).toHaveText(
    "1 record · 3 excluded without game time",
  );
  await capturePane(gmPanel, 828, info, "gm-game-time");

  const panel = await history(payer);
  const clock = panel.getByLabel("Sort by");

  await panel.getByLabel("Status", { exact: true }).selectOption("paid");
  await expect(panel.locator("[data-filter-count]")).toHaveText(
    "0 records · 1 excluded without game time",
  );
  await expect(panel.getByText("No cards with game time")).toBeVisible();
  await capturePane(panel, 412, info, "player-all-excluded");
  await clock.selectOption("real");
  await expect(panel.locator(".invoices-history-issue-dates")).toContainText(
    "Game time · Not recorded",
  );
  await expect(panel.locator(".invoices-history-issue-dates")).toContainText(/Real time · .*2026/);
  await capturePane(panel, 412, info, "player-real-time");
  await panel.locator("[data-history-open]").click();
  await panel.locator("[data-card-collection]").click();
  await expect(clock).toHaveValue("real");
});
