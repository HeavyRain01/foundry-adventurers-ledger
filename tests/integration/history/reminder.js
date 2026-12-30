import { expect, test } from "../helpers/world.js";
import { narrowInvoice } from "../helpers/pane-width.js";
import { captureUI } from "../helpers/evidence.js";

export async function sendReminder(row, page, { text, keys } = {}) {
  await row.locator("[data-invoice-remind]").click();

  const form = page.getByRole("dialog", { name: "Send reminder" });

  await expect(form.locator("[data-description-saved]")).toBeVisible();
  if (text) await customize(form, text);
  await expect(form.getByRole("heading", { name: "Overview", exact: true })).toHaveCount(0);
  await expect(form.locator("[data-reminder-time]")).toHaveCount(8);
  await expect(form.locator("[data-reminder-time]:checked")).toHaveCount(0);
  for (const key of keys) await form.locator('[value="' + key + '"] + span').click();
  await captureReminder(form, "gm");
  await form.locator(".form-footer").getByRole("button", { name: "Review transaction" }).click();

  const review = page.locator("[data-reminder-review]");

  await expect(review.locator(".invoices-invoice-details")).toBeVisible();
  await expect(review.locator("[data-reminder-id]")).toHaveCount(1);
  await expect(
    review.getByRole("heading", { name: "Review transaction", exact: true }),
  ).toBeFocused();
  await expect(review.locator(".invoices-reminder-notice table")).toHaveCount(0);
  await expect(review.locator(".invoices-reminder-text")).not.toContainText("{{");
  await expect(review.locator(".invoices-reminder-notice time")).toHaveCount(0);
  if (text) await expect(review).toContainText(text);
  await captureReminder(review, "review");
  await review.getByRole("button", { name: "Back to edit" }).click();
  await expect(form.locator("[data-reminder-time]:checked")).toHaveCount(keys.length);
  if (text) await expect(form.locator("[data-description-saved]")).toHaveText(text);
  await form.getByRole("button", { name: "Send reminder" }).click();
  await expect(form).toBeHidden();
}

export async function captureReminder(dialog, role, info) {
  if (info) await captureUI(dialog.page(), info, "online-reminder");
  await dialog.page().mouse.move(0, 0);
  for (const width of [412, 460, 740, 828]) {
    if (role !== "gm") await narrowInvoice(dialog, width);
    else
      await dialog.evaluate((root, width) => {
        foundry.applications.instances
          .get(root.id)
          .setPosition({ width, height: "auto", left: 10 });
      }, width);
    if (role === "gm") {
      const buttons = dialog.locator(".form-footer button");

      await expect(buttons).toHaveCount(3);

      const positions = await buttons.evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().top),
      );

      expect(new Set(positions).size).toBe(1);
    }
    await dialog.screenshot({ path: test.info().outputPath(role + "-" + width + ".png") });
  }
}

async function customize(form, text) {
  await form.locator("[data-description-edit]").click();
  await form.locator("[contenteditable=true][aria-label='Reminder message']").fill(text);
  await form.locator("[data-description-save]").click();
  await expect(form.locator("[data-restore-suggestion]")).toBeVisible();
}

export function verifyReceipt(receipt) {
  const coin = (amount) => ({ amount, label: "gp", path: "system.currency.gp" });

  expect(receipt).toMatchObject({
    before: [coin(20)],
    terms: [coin(2)],
    paid: [coin(2)],
    back: [],
  });
}
