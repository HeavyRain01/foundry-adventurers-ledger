import { inspectReminderTrigger } from "./helpers/reminder-trigger.js";
import { historyRecord, incoming, issue, seedActor } from "./helpers/invoice.js";
import { expect, test } from "./helpers/world.js";

async function sendFromReview(gm, record, message) {
  await record.locator("[data-invoice-remind]").click();
  const form = gm.getByRole("dialog", { name: "Send reminder" });
  await form.locator("[data-description-edit]").click();
  const editor = form.locator("[contenteditable=true]");
  await editor.press("Control+a");
  await editor.press("Backspace");
  await editor.click();
  await editor.press("Control+b");
  await editor.pressSequentially(message);
  await form.locator("[data-description-save]").click();
  await form.getByRole("button", { name: "Review transaction" }).click();
  const review = gm.getByRole("dialog", { name: "Review transaction" });
  await expect(review.locator(".invoices-reminder-text strong")).toHaveText(message);
  await expect(review.locator(".invoices-invoice-charge-circles")).toBeVisible();
  await review.getByRole("button", { name: "Send reminder" }).click();
  await expect(form).toBeHidden();
}

test("unseen reminders share one invoice and preserve an open response", async ({ world }) => {
  const { gm, open, rejoin } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  await issue(gm, seed, "Courier dues", 5);
  await expect(incoming(payer)).toBeVisible();
  await payer.goto("about:blank");
  const record = await historyRecord(gm, "Courier dues");
  await sendFromReview(gm, record, "First notice");
  await sendFromReview(gm, record, "Second notice");
  await rejoin(payer, "Payer");
  const invoice = incoming(payer);
  const notices = invoice.locator(".invoices-reminder-text strong");
  await expect(notices).toHaveText(["First notice", "Second notice"]);
  const comment = invoice.locator("[data-response-comment]");
  await comment.fill("Paying tomorrow");
  await sendFromReview(gm, record, "Third notice");
  await expect(notices).toHaveText(["First notice", "Second notice", "Third notice"]);
  await expect(comment).toHaveValue("Paying tomorrow");
  await expect(invoice).toHaveCount(1);
  await expect(invoice.locator(".invoices-reminder-summary")).toHaveCount(0);
});

async function insertDates(form) {
  await form.locator("[data-description-edit]").click();
  const editor = form.locator("[contenteditable=true]");
  await editor.press("Control+a");
  await editor.press("Backspace");
  await editor.pressSequentially("Issued {{");
  await expect(form.locator("[data-option]")).toHaveCount(8);
  await editor.pressSequentially("issueG");
  const option = form.locator('[data-option="issueGame"]');
  await expect(option).toBeVisible();
  const date = await option.locator("[data-option-type]").innerText();
  await editor.press("ArrowDown");
  await form.screenshot({ path: test.info().outputPath("reminder-suggestions.png") });
  await editor.press("Enter");
  await editor.pressSequentially(". Overdue {{issueElapsedR");
  await form.locator('[data-option="issueElapsedReal"]').click();
  await expect(editor).toHaveText("Issued {{issueGame}}. Overdue {{issueElapsedReal}}");
  return date;
}

test("reminder autocomplete resolves inline values separately from the table", async ({
  world,
}) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  await issue(gm, seed, "Inline dates", 5);
  await expect(incoming(payer)).toBeVisible();
  const record = await historyRecord(gm, "Inline dates");
  await inspectReminderTrigger(gm.locator('[data-manager-panel="history"]:visible'), 412);
  await record.locator("[data-invoice-remind]").press("Enter");
  const form = gm.getByRole("dialog", { name: "Send reminder" });
  await exerciseSuggestion(form);
  const date = await insertDates(form);
  await expect(form.locator("[data-reminder-time]:checked")).toHaveCount(0);
  await form.locator("[data-description-save]").click();
  await form.getByRole("button", { name: "Review transaction" }).click();
  const review = gm.getByRole("dialog", { name: "Review transaction" });
  await expect(review.locator(".invoices-reminder-text")).toContainText(
    "Issued " + date + ". Overdue ",
  );
  await expect(review.locator(".invoices-reminder-text")).not.toContainText("{{");
  await review.getByRole("button", { name: "Send reminder" }).click();
  const invoice = incoming(payer);
  await expect(invoice.locator(".invoices-reminder-text")).toContainText("Issued " + date);
  await expect(invoice.locator(".invoices-reminder-summary")).toHaveCount(0);
  expect(Math.round((await invoice.boundingBox()).width)).toBe(740);
});

async function exerciseSuggestion(form) {
  const preview = form.locator("[data-description-saved]");
  const date = form.locator('[value="issueGame"]');
  await expect(preview).toHaveText("A friendly reminder to review this transaction.");
  await date.check();
  await expect(preview).toContainText("(game time)");
  await form.locator("[data-description-edit]").click();
  const editor = form.locator("[contenteditable=true]");
  await expect(editor).toContainText("{{issueGame}}");
  await expect(form.locator('[data-action="review"]')).toBeDisabled();
  await editor.fill("Discard this");
  await form.locator("[data-description-cancel]").click();
  await expect(preview).toContainText("(game time)");
  await form.locator("[data-description-edit]").click();
  await editor.fill("My message");
  await form.locator("[data-description-save]").click();
  await date.uncheck();
  await expect(preview).toHaveText("My message");
  await form.locator("[data-restore-suggestion]").click();
  await expect(preview).toHaveText("A friendly reminder to review this transaction.");
  await expect(form.locator("[data-description-edit]")).toBeFocused();
}
