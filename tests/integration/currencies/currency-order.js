import { openOneOff } from "../helpers/invoice.js";
import { matchPaneWidth } from "../helpers/place-detail.js";
import { expect } from "../helpers/world.js";

export async function checkCurrencyOrder(gm, info, expected) {
  await gm.setViewportSize({ width: 1550, height: 1800 });
  await gm.evaluate(async () => {
    const payer = game.users.find((user) => user.name === "Payer");

    await foundry.documents.Actor.create({
      name: "Mira",
      type: "character",
      ownership: { [payer.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
    });
  });

  const composer = await openOneOff(gm);
  const pane = gm.locator("[data-manager-panel=compose]:visible");

  await matchPaneWidth(pane, gm, 1360);
  await showAllCoins(pane);
  for (const section of ["[data-catalog-prices]", "[data-rewards]"]) {
    const fields = composer.locator(section).locator("[data-currency-label]:visible");

    await expect(fields).toHaveCount(expected.length);

    const order = await fields.evaluateAll((inputs) =>
      inputs.map((input) => input.dataset.currencyLabel),
    );

    expect(order).toEqual(expected);

    const positions = await fields.evaluateAll((inputs) =>
      inputs.map((input) => input.getBoundingClientRect().left),
    );

    expect(positions.every((x, index) => !index || x > positions[index - 1])).toBe(true);
  }
  await pane.screenshot({ path: info.outputPath("compose-1360.png") });
}

async function showAllCoins(pane) {
  await pane.locator("[data-quote-policy]").click();

  const menu = pane.page().locator("dialog.invoices-quote-conversion-menu");

  for (const extra of await menu.locator("[data-extra-currency]:enabled").all()) {
    await extra.check();
  }
  await menu.locator("[data-apply]").click();
}
