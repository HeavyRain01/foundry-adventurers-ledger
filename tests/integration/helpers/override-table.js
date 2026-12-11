import { dropCatalogDocument } from "./catalog.js";
import { seedDeliveryTable } from "./delivery-table.js";
import { expect } from "./world.js";

export async function replaceOverrideTable(pane, info, name) {
  const gm = pane.page();
  const row = pane.locator('[data-input-type="rollTable"][data-override-input]');
  const toggle = row.getByRole("checkbox");
  const slot = row.locator("[data-service-table-drop]");
  await expect(slot).toBeHidden();
  await toggle.check();
  const prompt = slot.locator("[data-drop-prompt]");
  await expect(prompt).toHaveText("Courier delivery notes");
  const picker = slot.locator("[data-input-value]");
  const inherited = await picker.inputValue();
  const id = await seedDeliveryTable(gm);
  await gm.evaluate((id) => game.tables.get(id).update({ name: "Express delivery notes" }), id);
  await dropCatalogDocument(slot, "RollTable." + id);
  await expect(picker).toHaveValue(id);
  await expect(prompt).toHaveText("Express delivery notes");
  await row.screenshot({ path: info.outputPath(name + "-table-override.png") });
  await dropCatalogDocument(slot, "RollTable." + inherited);
  await expect(prompt).toHaveText("Courier delivery notes");
  await toggle.uncheck();
  await expect(slot).toBeHidden();
  await toggle.check();
  await dropCatalogDocument(slot, "RollTable." + id);
  await expect(picker).toHaveValue(id);
}
