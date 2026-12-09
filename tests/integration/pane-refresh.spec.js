import { seedActor } from "./helpers/invoice.js";
import { openManager } from "./helpers/manager.js";
import { openStatisticsPlayer, recordsFor, seedStatistics } from "./helpers/statistics.js";
import { expect, test } from "./helpers/world.js";

async function twoReports(ledger) {
  const layouts = ledger.getByLabel("Layouts", { exact: true });
  await layouts.click();
  await ledger.getByRole("button", { name: "Two columns" }).click();
  for (const index of [1, 2]) {
    await ledger
      .getByLabel("Pane " + index + " destination")
      .locator('[value="statistics"]')
      .click();
  }
}

test("Refresh reads new statistics only in the selected pane and keeps report filters", async ({
  world,
}) => {
  const { gm, open } = world;
  const seed = await seedActor(gm, { shared: true });
  const player = await openStatisticsPlayer(gm, open);
  const records = recordsFor(seed, 0);
  await gm.evaluate(seedStatistics, records.slice(0, 1));
  const ledger = await openManager(gm);
  await twoReports(ledger);
  const panes = ledger.locator('[data-manager-panel="statistics"]:visible');
  const personal = (await openManager(player)).locator('[data-manager-panel="statistics"]');
  for (const pane of [panes.first(), panes.last(), personal])
    await expect(pane.locator(".invoices-tender-totals")).toContainText("10 Gold");
  await panes.first().getByLabel("Interval").selectOption("month");
  await gm.evaluate(seedStatistics, records.slice(1, 2));
  const refresh = ledger.locator(
    '[data-pane-controls][data-instance="statistics"] [data-pane-refresh]',
  );
  await refresh.press("Enter");
  await expect(panes.first().locator(".invoices-tender-totals")).toContainText("17 Gold");
  await expect(refresh).toBeFocused();
  await expect(panes.first().getByLabel("Interval")).toHaveValue("month");
  await expect(panes.last().locator(".invoices-tender-totals")).toContainText("10 Gold");
  await personal.getByRole("button", { name: "Refresh pane" }).press("Space");
  await expect(personal.locator(".invoices-tender-totals")).toContainText("17 Gold");
});
