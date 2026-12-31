import {
  closeLedger,
  openCurrencies,
  openLedger,
  openManager,
  saveStartupLayout,
} from "../helpers/manager.js";
import { history } from "../helpers/invoice.js";
import { expect, test } from "../helpers/world.js";

async function pairedCurrencies(gm) {
  await openCurrencies(gm);
  const ledger = await openManager(gm);
  await ledger.getByLabel("Layouts", { exact: true }).click();
  await ledger.getByRole("button", { name: "Two columns" }).click();
  await ledger.getByLabel("Pane 2 destination").locator('[value="currencies"]').click();
  const panes = ledger.locator('[data-manager-panel="currencies"]:visible');
  await expect(panes).toHaveCount(2);
  await saveStartupLayout(ledger, "Currencies pair");
  return panes;
}

async function assertPair(panes, secondExpanded) {
  await expect(panes).toHaveCount(2);
  for (const pane of await panes.all()) {
    await expect(pane.locator("[data-grid-lock]")).toHaveAttribute("aria-pressed", "true");
  }
  await expect(panes.first().locator("[data-grid-toggle]")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(panes.last().locator("[data-grid-toggle]")).toHaveAttribute(
    "aria-expanded",
    String(secondExpanded),
  );
}

test("a player's compact History reopens independently of the GM's History", async ({
  world: { gm, open },
}) => {
  const payer = await open("Payer");
  const playerHistory = await history(payer);
  const lock = playerHistory.locator("[data-grid-lock]");
  const toggle = playerHistory.locator("[data-grid-toggle]");

  await expect(lock).toHaveAttribute("aria-pressed", "false");
  await lock.press("Enter");
  await expect(lock).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.press("Space");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await closeLedger(payer);

  const gmHistory = await history(gm);

  await expect(gmHistory.locator("[data-grid-lock]")).toHaveAttribute("aria-pressed", "false");
  await expect(gmHistory.locator("[data-grid-toggle]")).toHaveAttribute("aria-expanded", "true");
  await history(payer);
  await expect(lock).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
});

test("duplicate currency panes restore personal locks after closing and reloading", async ({
  world: { gm },
}) => {
  const panes = await pairedCurrencies(gm);
  for (const pane of await panes.all()) await pane.locator("[data-grid-lock]").press("Enter");
  await panes.last().locator("[data-grid-toggle]").press("Space");
  await closeLedger(gm);
  await openLedger(gm);
  await assertPair(panes, false);
  await gm.reload();
  await gm.waitForFunction(() => game.ready);
  await openLedger(gm);
  await assertPair(panes, false);
  await panes.last().locator("[data-grid-toggle]").press("Space");
  await closeLedger(gm);
  await openLedger(gm);
  await assertPair(panes, true);
  await panes.first().locator("[data-grid-lock]").press("Enter");
  await closeLedger(gm);
  await openLedger(gm);
  await expect(panes.first().locator("[data-grid-lock]")).toHaveAttribute("aria-pressed", "false");
  await expect(panes.last().locator("[data-grid-lock]")).toHaveAttribute("aria-pressed", "true");
});
