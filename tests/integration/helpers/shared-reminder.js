import { test, expect } from "./world.js";
import { resize } from "./shared-reports.js";

export async function writeReminder(gm, message, review = true) {
  const form = gm.getByRole("dialog", { name: "Send reminder" });
  await expect(form.locator(".invoices-reminder-message")).toBeVisible();
  await form.locator('[data-reminder-time][value="issueReal"]').check();
  await expect(form.locator("[data-description-saved]")).not.toContainText("{{");
  await resize(form.locator(".invoices-reminder-message"), 412);
  await form.screenshot({ path: test.info().outputPath("reminder-form.png") });
  await form.locator("[data-description-edit]").click();
  const editor = form.locator("[contenteditable=true]");
  await editor.press("Control+a");
  await editor.press("Backspace");
  await editor.click();
  await editor.press("Control+b");
  await editor.pressSequentially(message);
  await form.locator("[data-description-save]").click();
  const preview = gm.getByRole("dialog", { name: "Review transaction" });
  if (review) {
    await form.getByRole("button", { name: "Review transaction" }).click();
    await expect(preview.locator(".invoices-reminder-text strong")).toHaveText(message);
    await preview.screenshot({ path: test.info().outputPath("reminder-preview.png") });
  }
  await (review ? preview : form).getByRole("button", { name: "Send reminder" }).click();
  await expect(form).toBeHidden();
}
