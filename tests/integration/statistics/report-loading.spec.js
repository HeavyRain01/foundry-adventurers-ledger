import { openManager } from "../helpers/manager.js";
import { expect, test } from "../helpers/world.js";

async function holdColdStart(page, destination) {
  await page.evaluate((name) => {
    const frame = window.requestAnimationFrame;
    window.requestAnimationFrame = (callback) => {
      if (document.querySelector(`[data-manager-panel="${name}"] [aria-busy="true"]`)) {
        window.requestAnimationFrame = frame;
        window.releaseReport = () => frame.call(window, callback);
        return 0;
      }
      return frame.call(window, callback);
    };
  }, destination);
}
test("History and Statistics show their loading state only on first mount", async ({
  world,
}, info) => {
  const page = world.gm;
  const ledger = await openManager(page);
  const nav = ledger.locator("[data-pane-controls]:visible").first();
  for (const destination of ["history", "statistics", "history", "statistics"]) {
    const panel = ledger.locator(`[data-manager-panel="${destination}"]`);
    const cold = !(await panel.locator("[data-manager-content] > *").count());
    if (cold) await holdColdStart(page, destination);
    await nav.locator(`[value="${destination}"]`).click();
    const loading = panel.getByRole("status").filter({ hasText: "Loading" });
    if (cold) {
      await expect(loading).toBeVisible();
      await panel.evaluate((node) => {
        node.style.width = "828px";
        node.style.padding = "0";
      });
      const box = await panel.boundingBox();
      await page.screenshot({
        path: info.outputPath(destination + "-loading.png"),
        clip: { ...box, height: 240 },
      });
    } else await expect(loading).toHaveCount(0);
    if (cold) await page.evaluate(() => window.releaseReport());
    await expect(panel.locator(".invoices-" + destination).first()).toBeVisible();
    await expect(loading).toHaveCount(0);
  }
});
