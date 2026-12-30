import { dropCatalogDocument } from "../helpers/catalog.js";
import { ledgerDialog, openCurrencies } from "../helpers/manager.js";
import { matchPaneWidth } from "../helpers/place-detail.js";
import { expect, test } from "../helpers/world.js";

async function registerExampleModel(gm) {
  await gm.evaluate(() => {
    const { NumberField, SchemaField, StringField } = foundry.data.fields;

    class GuildModel extends foundry.abstract.TypeDataModel {
      static defineSchema() {
        return {
          vault: new SchemaField({ tally: new NumberField({ label: "Guild marks" }) }),
          quantity: new StringField(),
        };
      }
    }
    CONFIG.Actor.dataModels.guild = GuildModel;
    CONFIG.Item.dataModels.guild = GuildModel;
  });
}

async function twoColumnPane(gm) {
  const pane = await openCurrencies(gm);
  const ledger = ledgerDialog(gm);

  await ledger.getByLabel("Layouts", { exact: true }).click();
  await ledger.getByRole("button", { name: "Two columns" }).click();
  await matchPaneWidth(pane, gm, 484, 2);
  await gm
    .locator("#notifications .notification")
    .filter({ hasText: /screen resolution|increase your resolution/i })
    .evaluateAll((notes) => notes.forEach((note) => note.click()));

  return pane;
}

async function checkItemLookup(pane, gm, info) {
  await pane.getByRole("combobox", { name: "Storage", exact: true }).selectOption("source");

  const quantity = pane.getByLabel("Item quantity path");

  await quantity.fill("guild marks");
  await expect(pane.getByRole("option", { name: /vault.tally/ })).toBeVisible();

  const uuid = await gm.evaluate(
    async () => (await foundry.documents.Item.create({ type: "loot", name: "Stamped coin" })).uuid,
  );

  await dropCatalogDocument(pane.locator("[data-currency-drop]"), uuid);
  await expect(pane.locator("[data-currency-drop]")).toContainText("Stamped coin");
  await quantity.fill("vault.tally");
  await expect(pane.getByRole("status")).toContainText("No matching properties");
  await quantity.fill("quant");
  await quantity.press("ArrowDown");

  const suggestions = pane.getByRole("listbox");

  await expect(suggestions.getByRole("option", { selected: true })).toContainText(
    "system.quantity",
  );
  await pane.screenshot({ path: info.outputPath("item-keyboard-484.png") });
  await quantity.press("Enter");
  await expect(quantity).toHaveValue("system.quantity");
  await expect(quantity).toBeFocused();
  await expect(pane.getByRole("listbox")).toBeHidden();
}

test("New and Edit discover registered property paths and preserve manual input", async ({
  world,
}, info) => {
  const { gm } = world;

  await registerExampleModel(gm);

  const pane = await twoColumnPane(gm);

  await pane.getByRole("button", { name: "New Currency" }).click();
  await pane.getByLabel("Display label").fill("Mint test");

  const actor = pane.getByRole("combobox", { name: "Actor field path" });

  await actor.fill("currency");
  await expect(pane.getByRole("option", { name: /system.currency.gp/ })).toBeVisible();
  await pane.screenshot({ path: info.outputPath("actor-suggestions-484.png") });
  await actor.fill("guild marks");
  await pane.getByRole("option", { name: /system.vault.tally/ }).click();
  await expect(actor).toHaveValue("system.vault.tally");
  await actor.fill("system.homebrew.coins");
  await expect(pane.getByRole("status")).toContainText("No matching properties");
  await pane.screenshot({ path: info.outputPath("manual-484.png") });
  await actor.press("Escape");
  await expect(actor).toHaveValue("system.homebrew.coins");
  await pane.getByRole("button", { name: "Save changes" }).click();
  await pane.getByRole("button", { name: "Edit Mint test" }).click();
  await expect(actor).toHaveValue("system.homebrew.coins");
  await checkItemLookup(pane, gm, info);
});
