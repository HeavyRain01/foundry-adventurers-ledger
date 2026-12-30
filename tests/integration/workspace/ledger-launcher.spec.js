import { closeLedger, openManager, openSettings } from "../helpers/manager.js";
import { expect, test } from "../helpers/world.js";

test("the scene toolbar opens the GM and player workspaces", async ({ world }, info) => {
  for (const [role, page] of [
    ["gm", world.gm],
    ["player", await world.open("Payer")],
  ]) {
    const launcher = page.getByRole("button", { name: "Adventurer’s Ledger", exact: true });
    await expect(launcher).toBeVisible();
    await checkLauncherSize(launcher);
    const notes = page.locator('[data-action="control"][data-control="notes"]');
    if (await notes.count()) {
      expect(
        await notes.evaluate((button) =>
          Boolean(button.closest("li").nextElementSibling?.querySelector("[data-invoice-manager]")),
        ),
      ).toBe(true);
    }
    await launcher
      .locator("xpath=ancestor::menu[1]")
      .screenshot({ path: info.outputPath(role + "-toolbar.png") });
    await launcher.evaluate((element) => element.style.setProperty("--control-size", "40px"));
    await expect(launcher).toHaveCSS("width", "40px");
    await expect(launcher.locator("img")).toHaveCSS("width", "25px");
    await launcher.screenshot({ path: info.outputPath(role + "-launcher-40.png") });
    await launcher.evaluate((element) => element.style.removeProperty("--control-size"));
    await openManager(page);
    await closeLedger(page);
    await openSettings(page);
    await expect(page.locator("section.settings [data-invoice-manager]")).toHaveCount(0);
  }
});

async function checkLauncherSize(launcher) {
  const button = await launcher.boundingBox();
  const icon = await launcher.locator("img").boundingBox();
  expect(icon.width).toBeCloseTo(button.width * 0.625, 0);
  expect(icon.height).toBeCloseTo(icon.width, 0);
  expect(icon.x + icon.width / 2).toBeCloseTo(button.x + button.width / 2, 0);
  expect(icon.y + icon.height / 2).toBeCloseTo(button.y + button.height / 2, 0);
}
