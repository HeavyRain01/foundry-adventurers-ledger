import { openCatalog } from "./helpers/catalog.js";
import { paneBack } from "./helpers/pane-back.js";
import { catalogRecord } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

const service = "Guild courier delivery";
const variation = "Express delivery";

async function openVariation(gm) {
  const serviceId = await catalogRecord(gm, { kind: "service", name: service, terms: {} });
  const variantId = await catalogRecord(gm, {
    kind: "variant",
    name: variation,
    serviceId,
    terms: {},
  });
  const ledger = await openCatalog(gm);
  const pane = ledger.locator("[data-manager-panel=catalog]:visible");
  await pane
    .locator('[data-service-card] [data-catalog-detail="' + serviceId + '"]')
    .first()
    .click();
  await pane.locator('[data-catalog-detail="' + variantId + '"]').click();
  return pane;
}

test("Service variation edits keep the Services path and return to the selected card", async ({
  world: { gm },
}) => {
  const pane = await openVariation(gm);
  const back = await paneBack(pane);
  const edit = pane.locator("[data-catalog-edit-inline]");
  const editor = pane.locator(".invoices-variation-editor");
  const path = editor.locator("nav");
  await checkCancel(pane, edit, editor, path);
  await edit.click();
  await path.getByRole("button", { name: service }).click();

  const link = pane.getByRole("button", { name: variation, exact: true });
  await expect(link).toBeFocused();
  await link.click();
  await edit.click();
  await expect(editor).toBeVisible();
  await back.press("Enter");
  await expect(edit).toBeFocused();
  await back.press("Enter");
  await expect(link).toBeFocused();
  await checkDraft(pane, back);
});

async function checkCancel(pane, edit, editor, path) {
  await edit.press("Enter");
  await expect(path.locator("button")).toHaveText(["Services", service, variation]);
  await expect(path.locator("[aria-current=page]")).toHaveText("Edit Variation");
  await editor.locator("[name=variationName]").fill("Discard this change");
  await editor.locator("[data-variation-cancel]").press("Enter");
  await expect(edit).toBeFocused();
  await expect(pane.locator("nav [aria-current=page]")).toHaveText(variation);
  await edit.click();
  await path.getByRole("button", { name: variation }).click();
  await expect(edit).toBeFocused();
}

async function checkDraft(pane, back) {
  await pane.locator("[data-catalog-edit-inline]").click();
  const name = pane.locator('[name="name"]');
  await name.fill("Unsaved courier");
  const edit = pane.locator("[data-variation-edit]");
  await edit.click();
  const editor = pane.locator(".invoices-variation-editor");
  await expect(editor.locator("nav button")).toHaveText(["Services", "Unsaved courier", variation]);
  await back.press("Enter");
  await expect(edit).toBeFocused();
  await expect(name).toHaveValue("Unsaved courier");
  await edit.click();
  await editor.locator("[data-variation-cancel]").click();
  await expect(name).toHaveValue("Unsaved courier");
  await expect(edit).toBeFocused();
}
