import { expect, test } from "../helpers/world.js";
import { viewStatistics } from "../helpers/conversion.js";
import { captureStatistics } from "../helpers/statistics.js";

export async function checkDinnerReport(gm, settled) {
  const view = await viewStatistics(gm, 828);
  const total = view.locator(".invoices-tender-totals li");
  const count = view.locator("[data-filter-count]");
  await expect(count).toHaveText("1 matching transaction");
  await expect(total).toHaveText(settled ? "20 Gold" : "10 Gold");
  await view.locator('[data-stat="user"]').selectOption({ label: "Payer" });
  const actor = view.locator('[data-stat="actor"]');
  await expect(actor.locator("option")).toHaveCount(settled ? 3 : 2);
  await actor.selectOption({ label: settled ? "Elin" : "Cora" });
  await expect(total).toHaveText("10 Gold");
  await expect(count).toHaveText("1 matching transaction");
  await captureStatistics(view, test.info().outputPath(settled ? "resumed.png" : "confirmed.png"));
  await view.locator('[data-stat="mode"][value="rewards"]').check();
  await expect(count).toHaveText("0 matching transactions");
  await expect(total).toHaveCount(0);
}
