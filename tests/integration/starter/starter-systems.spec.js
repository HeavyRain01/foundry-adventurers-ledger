import { openLedger } from "../helpers/manager.js";
import { expect, test } from "../helpers/world.js";

for (const [systemId, fixture, unit] of [
  ["pf2e", "E2E_FOUNDRY_PF2E", "pf2eCoin"],
  ["TheWitcherTRPG", "E2E_FOUNDRY_WITCHER", "system.currency.crown"],
]) {
  test.describe(systemId, () => {
    test.use({ systemId, inspectStarter: true });
    test.skip(!process.env[fixture], "Requires the corresponding system fixture");
    test("starter uses system identities for both charges and payouts", async ({ world }) => {
      const gm = world.gm;

      await openLedger(gm);

      const dialog = gm.getByRole("dialog", { name: "Starter catalog", exact: true });

      await dialog.getByRole("button", { name: "Import now" }).click();
      await expect(dialog.getByRole("combobox", { name: "Prices" })).toHaveValue(systemId);
      await dialog.getByRole("button", { name: "Import catalog" }).click();
      await expect(dialog.getByText("31 entries added", { exact: true })).toBeVisible({
        timeout: 30000,
      });

      const services = await gm.evaluate(() =>
        game.journal.contents
          .map((j) => j.getFlag("adventurers-ledger", "catalogEntry"))
          .filter((row) => row?.kind === "service"),
      );

      expect(services).toHaveLength(19);
      expect(services.find((row) => row.name === "Overnight stay").terms.price[0].tender).toContain(
        unit,
      );
      expect(
        services.find((row) => row.name === "Courier pay").terms.rewards[0].tenderId,
      ).toContain(unit);
    });
  });
}
