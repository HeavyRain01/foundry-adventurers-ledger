import { catalogRecord } from "../helpers/service-list.js";
import { test, expect } from "../helpers/world.js";
import { addServiceCurrency, openCatalogSection } from "../helpers/catalog.js";
import { setup } from "../helpers/editor-world.js";
test("A dirty Service resolves before a variation and the child saves once", async ({
  world: { gm },
}) => {
  const { ledger, dialog } = await setup(gm);
  await openCatalogSection(ledger, "Services");
  await ledger
    .getByRole("button", { name: /^Courier/ })
    .first()
    .click();
  await ledger.locator("[data-catalog-edit-inline]").first().click();
  const form = ledger.getByRole("form", { name: "Edit Service" });
  const name = form.locator("[name=name]");
  await name.fill("Discard this");
  await form.locator("[data-variation-add]").click();
  await dialog.getByText("Discard changes").click();
  await expect(name).toHaveValue("Courier");
  await form.locator("[name=variationName]").fill("Fast delivery");
  await form.locator("[data-variation-apply]").click();
  await expect(form.locator("[data-variation-edit]")).toHaveCount(1);
  await openCatalogSection(ledger, "Places");
  await expect(dialog).toHaveCount(0);
  await openCatalogSection(ledger, "Services");
  await expect(form).toHaveCount(0);
  await expect(ledger.getByText("Fast delivery", { exact: true }).first()).toBeVisible();
});
test("A menu switch discards changes and a reverted Place exits silently", async ({
  world: { gm },
}) => {
  const { ledger, dialog } = await setup(gm);
  const open = async () => {
    await openCatalogSection(ledger, "Places");
    await ledger
      .locator("[data-place-card]")
      .getByRole("button", { name: "Edit", exact: true })
      .click();
  };
  await open();
  const field = ledger.locator("[data-manager-panel=places] [name=name]");
  await field.fill("Discard");
  await openCatalogSection(ledger, "Services");
  await dialog.getByText("Discard changes").click();
  await expect(field).toHaveCount(0);
  await open();
  await expect(field).toHaveValue("Guild Hall");
  await field.fill("Revert");
  await field.fill("Guild Hall");
  await ledger.locator("[data-manager-panel=places] [data-catalog-cancel]").click();
  await expect(field).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
});
test("Creating a parent requires saving first and a variation commits from the exit dialog", async ({
  world: { gm },
}) => {
  const { ledger, dialog } = await setup(gm);
  await openCatalogSection(ledger, "Services");
  await ledger.getByRole("button", { name: "New Service", exact: true }).click();
  const form = ledger.getByRole("form", { name: "New Service" });
  await form.locator("[name=name]").fill("Express post");
  await addServiceCurrency(form, "gp", "4");
  await form.locator("[data-variation-add]").click();
  await expect(dialog.getByText("Discard changes")).toHaveCount(0);
  await dialog.screenshot({ path: test.info().outputPath("new-parent.png") });
  await dialog.getByText("Save and continue").click();
  await ledger.locator("[name=variationName]").fill("Far away");
  await openCatalogSection(ledger, "Places");
  await dialog.screenshot({ path: test.info().outputPath("variation.png") });
  await dialog.getByText("Save and continue").click();
  await expect(ledger.locator("[data-manager-panel=places]")).toBeVisible();
  await openCatalogSection(ledger, "Services");
  await ledger
    .getByRole("button", { name: /^Express post/ })
    .first()
    .click();
  await expect(ledger.getByText("Far away", { exact: true }).first()).toBeVisible();
});
test("A list can be discarded separately from Compose and a folder saved on Cancel", async ({
  world: { gm },
}) => {
  const { ledger, dialog } = await setup(gm);
  await openCatalogSection(ledger, "Compose");
  const title = ledger.locator("[data-manager-panel=compose] [name=title]");
  await title.fill("Keep me");
  await ledger.locator("[data-list-new]").click();
  await ledger.locator("[data-list-name]").fill("Temporary party");
  await openCatalogSection(ledger, "Services");
  await expect(dialog).toContainText("Temporary party");
  await dialog.screenshot({ path: test.info().outputPath("recipient-list.png") });
  await dialog.getByText("Discard changes").click();
  await ledger.locator("[data-folder-create]:visible").click();
  await gm.locator(".invoices-folder-settings [name=name]").fill("Outpost");
  await gm
    .locator(".invoices-folder-settings")
    .locator("xpath=ancestor::form")
    .getByText("Cancel")
    .click();
  const folderDialog = gm.locator(".invoices-draft-dialog");
  await folderDialog.screenshot({ path: test.info().outputPath("folder.png") });
  await folderDialog.getByText("Save and continue").click();
  await expect(ledger.locator("[data-folder-card]:visible")).toContainText("Outpost");
  await openCatalogSection(ledger, "Compose");
  await expect(title).toHaveValue("Keep me");
  await expect(ledger.locator("[data-list-name]")).toBeHidden();
});
test("Back, breadcrumbs and refresh protect changed categories", async ({ world: { gm } }) => {
  const categoryId = await catalogRecord(gm, { kind: "category", name: "Transport" });
  const { ledger, dialog } = await setup(gm);
  await openCatalogSection(ledger, "Categories");
  const button = ledger.locator(`[data-category-edit="${categoryId}"]:visible`);
  const pane = ledger.locator("[data-manager-panel=categories]:visible");
  const name = pane.locator("[name=name]");
  await button.click();
  await name.fill("Vehicles");
  await ledger.locator("[data-pane-back]:visible").first().click();
  await dialog.screenshot({ path: test.info().outputPath("category.png") });
  await dialog.getByText("Keep editing").click();
  await expect(name).toHaveValue("Vehicles");
  await pane.locator("[data-card-collection]").first().click();
  await dialog.getByText("Discard changes").click();
  await button.click();
  await expect(name).toHaveValue("Transport");
  await name.fill("Coaches");
  await ledger.locator("[data-pane-refresh]:visible").first().click();
  await dialog.getByText("Save and continue").click();
  await expect(name).toHaveCount(0);
  await expect(pane).toContainText("Coaches");
});
