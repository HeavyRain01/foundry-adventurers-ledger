import { seedActor } from "../helpers/invoice.js";
import { test, expect } from "../helpers/world.js";
import { openCurrencies, ledgerDialog } from "../helpers/manager.js";
import { openCatalogSection } from "../helpers/catalog.js";
import { matchPaneWidth } from "../helpers/place-detail.js";

const currency = "Фальшивая монета";

function wordLines(label) {
  const range = document.createRange();

  return [...label.textContent.matchAll(/\S+/g)].map(({ index, 0: word }) => {
    range.setStart(label.firstChild, index);
    range.setEnd(label.firstChild, index + word.length);

    return range.getClientRects().length;
  });
}

test("Compose keeps currency words intact above aligned Price and Rewards inputs", async ({
  world: { gm },
}, info) => {
  await gm.setViewportSize({ width: 1550, height: 2200 });
  await seedActor(gm);

  const editor = await openCurrencies(gm);
  const gold = editor.locator("[data-currency-row]").filter({ hasText: "system.currency.gp" });

  await gold.getByRole("button", { name: /^Edit / }).click();
  await editor.locator("[name=label]").fill(currency);
  await editor.getByRole("button", { name: "Save changes" }).click();
  await expect(editor.locator("[data-currency-row]").filter({ hasText: currency })).toBeVisible();

  const ledger = await openCatalogSection(ledgerDialog(gm), "Compose");

  await ledger.locator("[data-pane-controls][data-instance=compose] [data-pane-refresh]").click();

  const pane = ledger.locator("[data-manager-panel=compose]:visible");
  const labels = pane
    .locator(".invoices-currency-amount__label > span:visible")
    .filter({ hasText: currency });

  await expect(labels).toHaveCount(2);
  for (const width of [1360, 326]) {
    await matchPaneWidth(pane, gm, width);
    await pane.screenshot({ path: info.outputPath("currency-" + width + ".png") });
    for (const label of await labels.all()) {
      expect(await label.evaluate(wordLines)).toEqual([1, 1]);

      const row = label.locator("xpath=ancestor::*[@data-currency-columns]");

      expect(await row.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);

      const inputs = row.locator("[data-currency-amount]:visible");

      expect((await inputs.first().boundingBox()).y).toBe((await inputs.nth(1).boundingBox()).y);
    }
  }
});
