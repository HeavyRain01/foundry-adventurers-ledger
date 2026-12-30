import { selectPlaceService } from "../helpers/place-switch.js";
import { expect } from "@playwright/test";
import { addServiceCurrency, openCatalogSection, saveEntry } from "../helpers/catalog.js";

export async function expectCatalogFolders(gm) {
  const placements = await gm.evaluate(() => {
    const catalog = game.journal.filter((journal) =>
      journal.getFlag("adventurers-ledger", "catalogEntry"),
    );
    return Object.fromEntries(
      catalog.map((journal) => {
        const entry = journal.getFlag("adventurers-ledger", "catalogEntry");
        return [entry.kind, journal.folder?.name];
      }),
    );
  });
  const inline = await gm.evaluate(() =>
    game.journal.map((doc) => doc.getFlag("adventurers-ledger", "catalogEntry")).filter(Boolean),
  );
  expect(inline.find((row) => row.name === "Dinner").variations.map((row) => row.name)).toEqual([
    "Feast",
  ]);
  expect(inline.find((row) => row.name === "The Lion Inn").links[0].overrides).toHaveLength(1);
  expect(placements).toEqual({
    category: "Categories",
    place: "Places",
    service: "Services",
  });
}

export async function addDinnerOverrides(manager) {
  await openCatalogSection(manager, "Places");
  await manager.getByRole("button", { name: /^The Lion Inn \(/ }).click();
  await manager.getByRole("button", { name: "Edit The Lion Inn" }).click();
  const form = manager.getByRole("form", { name: "Edit Place" });
  await selectPlaceService(form, "Dinner");
  await form.locator("[data-place-disclosure]").click();
  for (const [name, amount] of [
    ["Dinner", "6"],
    ["Feast", "8"],
  ]) {
    await form.getByRole("button", { name: "Edit " + name, exact: true }).click();
    if (name === "Dinner") await form.page().locator(".invoices-draft-dialog [value=save]").click();
    const editor = form.locator(".invoices-variation-editor");
    await editor.getByRole("combobox", { name: "Price", exact: true }).selectOption("custom");
    await addServiceCurrency(editor, "gp", amount);
    await editor.getByRole("button", { name: "Save changes" }).click();
  }
  await saveEntry(form);
}
