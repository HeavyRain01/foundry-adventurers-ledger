import { openCurrencies } from "../helpers/manager.js";
import { expect } from "../helpers/world.js";

export async function checkDenominations(gm, info) {
  const pane = await openCurrencies(gm);
  const rows = pane.locator("[data-currency-row]");

  await expect(pane.locator("[data-show-currency]:checked")).toHaveCount(1);
  for (const index of [0, 1, 4, 6]) await expect(rows.nth(index)).toContainText("Minimum 0.5");
  for (const index of [2, 3, 5]) await expect(rows.nth(index)).toContainText("Minimum 0.25");
  await checkWitcherPreview(pane);
  await pane.evaluate((node) => {
    node.style.inlineSize = "484px";
  });
  await pane.screenshot({ path: info.outputPath("currencies-484.png") });
  await pane.getByRole("button", { name: "Edit Crown" }).click();
  await pane.locator("[data-add-piece]").click();
  await expect(pane.locator("[data-piece]")).toHaveCount(2);

  const last = pane.locator("[data-piece]").last();

  await last.locator("[name=pieceName]").fill("Quarter crown");
  await last.locator("[name=pieceValue]").fill("0.3");
  await expect(pane.locator("[data-pieces] output")).toContainText("smallest must divide");
  await last.locator("[name=pieceValue]").fill("0.25");
  await expect(pane.locator("[data-pieces] output")).toHaveText("Minimum 0.25");
  await pane.screenshot({ path: info.outputPath("pieces-484.png") });
  await pane.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(rows.first()).toContainText("Minimum 0.25");
  await pane.getByRole("button", { name: "Edit Crown" }).click();
  await expect(pane.locator("[name=pieceName]").last()).toHaveValue("Quarter crown");
}

async function checkWitcherPreview(pane) {
  await pane.locator('[data-currency="reporting"]').click();
  await expect(pane.locator("[name=conversions]")).not.toBeChecked();
  await expect(pane.locator("[name=allowChange]")).not.toBeChecked();
  await pane.locator('[data-preview-price] [data-preview-coin="Crown"]').clear();
  await pane.locator('[data-preview-price] [data-preview-coin="FalseCoin"]').fill("5");
  await expect(pane.locator("[data-split-preview]")).toContainText("2.5 FalseCoin");
  await pane.locator("[data-report-back]").click();
}

export async function verifyDefaults(gm) {
  const editor = await openCurrencies(gm);
  const rows = editor.locator("[data-currency-row]");
  const units = ["crown", "oren", "floren", "lintar", "ducat", "bizant", "falsecoin"];
  const names = ["Crown", "Oren", "Floren", "Lintar", "Ducat", "Bizant", "FalseCoin"];

  await expect(rows).toHaveCount(units.length);
  for (const [index, unit] of units.entries()) {
    await expect(rows.nth(index)).toContainText(`system.currency.${unit}`);
    await expect(rows.nth(index)).toContainText(names[index]);
  }
  await rows.first().getByRole("button", { name: "Edit Crown" }).click();
  await editor.getByLabel("Display label").fill("Custom crown");
  await editor.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(editor.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await expect(rows.first()).toContainText("Custom crown");
  await editor.getByRole("button", { name: "Restore system defaults" }).click();
  await editor.getByRole("button", { name: "Restore system defaults" }).click();
  await expect(rows.first()).toContainText("Crown");
}

export async function legacyCurrencies(gm) {
  await gm.evaluate(async () => {
    const definitions = ["crown", "oren", "floren"].map((unit) => ({
      kind: "actor",
      label: game.i18n.localize(CONFIG.WITCHER.currency[unit]),
      path: "system.currency." + unit,
      visible: true,
      precision: 2,
    }));

    await game.settings.set("adventurers-ledger", "paymentCurrencies", {
      definitions,
      reporting: { conversions: false },
    });
  });
}

export async function enableRegionalCoins(gm) {
  const pane = await openCurrencies(gm);

  for (const name of ["Oren", "Floren"])
    await pane.getByLabel("Show " + name + " by default").check();
  await pane.locator('[data-currency="save"]').click();
  await expect(pane.locator('[data-currency="save"]')).toBeDisabled();
  await pane.locator('[data-currency="reporting"]').click();
  await pane.locator("[name=conversions]").uncheck();
  await pane.locator("button[type=submit]").click();
  await expect(pane.locator("[data-show-currency]:checked")).toHaveCount(3);
}
