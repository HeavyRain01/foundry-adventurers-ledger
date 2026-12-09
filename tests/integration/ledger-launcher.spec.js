import { closeLedger, openManager, openSettings } from "./helpers/manager.js";
import { expect, test } from "./helpers/world.js";

test("the scene toolbar opens the GM and player workspaces", async ({ world }, info) => {
  for (const [role, page] of [
    ["gm", world.gm],
    ["player", await world.open("Payer")],
  ]) {
    const launcher = page.getByRole("button", { name: "Adventurer’s Ledger", exact: true });
    await expect(launcher).toBeVisible();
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
    await openManager(page);
    await closeLedger(page);
    await openSettings(page);
    await expect(page.locator("section.settings [data-invoice-manager]")).toHaveCount(0);
  }
});
