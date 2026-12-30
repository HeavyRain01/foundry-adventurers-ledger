import { test, expect } from "../helpers/world.js";

export async function writeReminder(gm, message) {
  const form = gm.getByRole("dialog", { name: "Send reminder" });

  await expect(form.locator(".invoices-reminder-message")).toBeVisible();
  await form.locator('[data-reminder-time][value="issueReal"]').check();
  await expect(form.locator("[data-description-saved]")).not.toContainText("{{");
  await form.evaluate((node) => {
    foundry.applications.instances.get(node.id).setPosition({ width: 412, height: "auto" });
  });
  await expect(form).toHaveCSS("width", "412px");
  await form.screenshot({ path: test.info().outputPath("reminder-form.png") });
  await form.locator("[data-description-edit]").click();

  const editor = form.locator("[contenteditable=true]");

  await editor.press("ControlOrMeta+a");
  await editor.press("Backspace");
  await editor.click();
  await editor.press("ControlOrMeta+b");
  await editor.pressSequentially(message);
  await form.locator("[data-description-save]").click();
  await expect(form.locator('[data-action="review"]')).toHaveCount(0);
  await form.getByRole("button", { name: "Send reminder" }).click();
  await expect(form).toBeHidden();
}
