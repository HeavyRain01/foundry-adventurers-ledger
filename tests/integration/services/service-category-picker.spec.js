import { openCatalogSection } from "../helpers/catalog.js";
import { openManager } from "../helpers/manager.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

async function openEditor(gm) {
  let categoryId;
  for (let index = 1; index <= 7; index++) {
    const id = await catalogRecord(gm, {
      kind: "category",
      name: "Group " + index,
      image: index === 7 ? "icons/svg/coins.svg" : "",
    });
    if (index === 7) categoryId = id;
  }
  await catalogRecord(gm, { kind: "service", name: "Courier", categoryId, terms: {} });
  const ledger = await openCatalogSection(await openManager(gm), "Services");
  await ledger
    .locator("[data-service-card]")
    .filter({ hasText: "Courier" })
    .locator("[data-service-edit]")
    .click();
  return ledger.getByRole("form", { name: "Edit Service" });
}

test("Service category picker shows five icon rows and keeps the selected category searchable", async ({
  world,
}, info) => {
  const form = await openEditor(world.gm);
  const target = form.locator("[data-category-target]");
  const dialog = form.getByRole("dialog", { name: "Choose category" });
  const selected = dialog.getByRole("button", { name: "Group 7", exact: true });
  await target.click();
  const search = dialog.getByRole("searchbox");
  await search.fill("Group");
  await expectFiveRows(dialog);
  await selected.scrollIntoViewIfNeeded();
  await dialog.screenshot({ path: info.outputPath("category-rows.png") });
  await search.fill("Group 7");
  await expect(selected).toBeDisabled();
  await expect(selected.locator("img")).toHaveAttribute("src", "icons/svg/coins.svg");
  await expect(selected.locator("img")).toHaveCSS("width", "32px");
  await search.fill("Group 1");
  await dialog.getByRole("button", { name: "Group 1", exact: true }).click();
  await target.click();
  await expect(selected).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Group 1", exact: true })).toBeDisabled();
  await search.press("Escape");
  await form.locator("[data-category-remove]").click();
  await target.click();
  await expect(dialog.locator("[data-category-choice]:disabled")).toHaveCount(0);
});

async function expectFiveRows(dialog) {
  const rows = dialog.locator("[data-category-choice]:visible");
  const bounds = await rows.evaluateAll((items) => items.map((item) => item.offsetTop));
  expect(bounds).toHaveLength(7);
  const results = dialog.locator(".invoices-category-browser__results");
  expect(await results.evaluate((list) => list.clientHeight)).toBe(bounds[5] - bounds[0]);
}
