import { expect } from "./world.js";
import { captureManagerUI } from "./manager.js";

export async function verifyOverrideCard(form, info) {
  const parent = form.getByRole("button", { name: "Edit Guild courier delivery" });
  await form.getByRole("button", { name: "Guild courier delivery", exact: true }).click();
  const child = form.getByRole("button", { name: "Edit Express delivery" });
  await child.click();
  await form.page().locator(".invoices-draft-dialog [value=save]").click();
  const editor = form.locator("[data-variation-editor]");
  await expect(parent).toBeHidden();
  await expect(form.locator("[data-place-service-drop]")).toBeHidden();
  await expect(editor.getByRole("heading", { name: "Edit Express delivery" })).toBeVisible();
  const price = editor.locator("[data-variation-mode=price]");
  await price.selectOption("custom");
  const gold = editor.locator('[data-catalog-prices] [data-currency-label="gp"]');
  await expect(gold).toHaveValue("8");
  await gold.fill("");
  await editor.locator("[data-variation-apply]").click();
  await expect(editor.locator("[data-variation-error]")).toBeVisible();
  await price.selectOption("none");
  await captureManagerUI(form.page(), info, "place-override-card");
  await editor.locator("[data-variation-cancel]").click();
  await form.page().locator(".invoices-draft-dialog [value=discard]").click();
  await expect(child).toBeFocused();
  await child.click();
  await expect(price).toHaveValue("inherit");
  await editor.locator("[data-card-collection]").click();
  await expect(child).toBeFocused();
}

export async function linkBySearch(form) {
  const target = form.locator("[data-place-service-drop]");
  await target.click();
  const search = form.getByRole("searchbox", { name: "Search services" });
  await search.fill("Missing");
  await expect(form.getByText("No services match your search.")).toBeVisible();
  await search.fill("Guild courier");
  const result = form.locator("[data-place-link-service]:visible");
  await expect(result.getByText("Delivery", { exact: true })).toBeVisible();
  await search.press("Tab");
  const link = result;
  await expect(link).toBeFocused();
  await link.press("Enter");
  await expect(target).toBeFocused();
  await expect(form.getByRole("dialog")).toHaveCount(0);
}

export async function selectPlaceService(form, name) {
  await form.locator("[data-place-service-drop]").click();
  const dialog = form.getByRole("dialog");
  await dialog.getByRole("searchbox").fill(name);
  await dialog.locator("[data-place-link-service]:visible").filter({ hasText: name }).click();
}
