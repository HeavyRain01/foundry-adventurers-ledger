import { checkToolbar } from "./description-toolbar.js";
import { expect } from "./world.js";

export async function checkQuoteEditor(composer, info) {
  const edit = composer.getByRole("button", { name: "Edit description" });
  await edit.click();
  const editor = composer.locator("[data-invoice-description]");
  await checkToolbar(editor);
  expect(await editor.locator("menu button").count()).toBeGreaterThan(10);
  await composer
    .locator("[data-quote-description]")
    .screenshot({ path: info.outputPath("quote-native-editor.png") });
  await expect(editor.locator("[contenteditable=true]")).toContainText("{{deliveryNote}}");
  await editor.locator("[contenteditable=true]").fill("Discard this edit");
  await composer.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(edit).toBeFocused();
  await edit.click();
  await composer.getByRole("button", { name: "Save description" }).click();
  await expect(composer.locator("[data-description-saved] strong")).toContainText("Use the gate");
}

export async function setCustomDescription(form, description) {
  await form.getByRole("button", { name: "Edit description" }).click();
  await form.locator("[data-description-editing] [contenteditable=true]").fill(description ?? "");
  await form.getByRole("button", { name: "Save description" }).click();
}
