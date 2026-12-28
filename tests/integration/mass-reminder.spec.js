import { sendAndOpen } from "./helpers/review.js";
import { inspectReminderTrigger } from "./helpers/reminder-trigger.js";
import { compose, history, seedActor } from "./helpers/invoice.js";
import { readInvoices } from "./helpers/issuance.js";
import { invoicePopup } from "./helpers/payment.js";
import { expect, test } from "./helpers/world.js";

const title = "Mass reminder test";
const description = "Shared guild dues";

async function issueGroup(gm) {
  const { actorId } = await seedActor(gm);

  await gm.evaluate(async () => {
    const user = game.users.find((row) => row.name === "Bystander");

    await foundry.documents.Actor.create({
      name: "Dara",
      type: "character",
      system: { currency: { gp: 12 } },
      ownership: { [user.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
    });
  });

  const panel = await compose(gm, { actorId, description, amount: 4 });

  await panel.locator("[name=title]").fill(title);
  await panel.getByLabel("Dara · Bystander").check();
  await panel.getByRole("button", { name: "Review transaction" }).click();
  await sendAndOpen(gm.locator(".invoices-review-page:visible"), "Send to 2 recipients");
  await expect.poll(() => readInvoices(gm)).toHaveLength(2);

  const ledger = await history(gm);

  await ledger.locator(".invoices-history-record-card__title").filter({ hasText: title }).click();
  await inspectReminderTrigger(ledger, 828);
  await ledger.locator("[data-mass-remind]").click();

  return gm.getByRole("dialog", { name: "Send reminder" });
}

async function switchRecipients(gm, form) {
  await expect(form.locator("[data-mass-count]")).toHaveText("2 recipients");
  await expect(form.locator("[data-mass-names]")).toContainText("Dara");
  await form.evaluate((root) =>
    foundry.applications.instances.get(root.id).setPosition({ width: 412, height: "auto" }),
  );
  await form.screenshot({ path: test.info().outputPath("mass-compose.png") });
  await form.locator('[value="issueGame"]').check();
  await form.getByRole("button", { name: "Review transaction" }).click();

  const review = gm.locator("[data-reminder-review]:visible");
  const actors = review.locator(".invoices-preview-recipient input");

  await expect(actors).toHaveCount(2);
  await expect(review).toBeVisible();
  for (const [index, actor] of ["Cora", "Dara"].entries()) {
    await review.locator(".invoices-preview-recipient__actor").filter({ hasText: actor }).click();
    await expect(review.locator(".invoices-invoice-details")).toContainText("For " + actor);
    await expect(review.locator(".invoices-reminder-text")).toContainText("(game time)");
    await review.screenshot({ path: test.info().outputPath("mass-review-" + index + ".png") });
  }
  await review.getByRole("button", { name: "Back to edit" }).click();
  await expect(form.locator('[value="issueGame"]')).toBeChecked();
  await form.getByRole("button", { name: "Review transaction" }).click();

  return review;
}

test("mass reminders use the Composer switcher and deliver privately to each outstanding invoice", async ({
  world,
}) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const other = await open("Bystander");
  const form = await issueGroup(gm);
  const review = await switchRecipients(gm, form);

  await review.getByRole("button", { name: "Send to 2 recipients" }).click();
  await expect(form).toBeHidden();
  for (const page of [payer, other]) {
    const popup = invoicePopup(page, description);

    await expect(popup.locator(".invoices-reminder-text")).toContainText("(game time)");
    await expect(popup.locator("[data-mass-names]")).toHaveCount(0);
    await expect(popup.locator(".invoices-reminder-notice")).toHaveCount(1);
  }
  await invoicePopup(payer, description).getByRole("button", { name: "Pay full balance" }).click();
  await expect(gm.locator("[data-mass-remind]")).toHaveCount(0);
});

test("mass reminder retries only the interrupted invoice", async ({ world }) => {
  const { gm } = world;
  const form = await issueGroup(gm);

  await form.evaluate((root) =>
    foundry.applications.instances.get(root.id).setPosition({ width: 412, height: "auto" }),
  );
  await gm.evaluate(() => {
    const hook = Hooks.on("preUpdateJournalEntry", (document) => {
      if (!document.getFlag("adventurers-ledger", "invoice")) return;
      Hooks.off("preUpdateJournalEntry", hook);

      return false;
    });
  });
  await form.getByRole("button", { name: "Send to 2 recipients" }).click();
  await expect(form.locator("[data-reminder-error]")).toContainText(
    "1 sent · 0 skipped · 1 failed",
  );
  await expect(form.locator("[data-mass-count]")).toHaveText("1 recipient");
  await form.screenshot({ path: test.info().outputPath("mass-retry.png") });
  await form.getByRole("button", { name: "Retry failed" }).click();
  await expect(form).toBeHidden();
  for (const invoice of await readInvoices(gm))
    expect(invoice.history.events.filter((row) => row.type === "reminder")).toHaveLength(1);
});

test("mass reminder skips a recipient who declines during editing", async ({ world }) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const form = await issueGroup(gm);
  const popup = invoicePopup(payer, description);

  await popup.getByLabel("Comment (optional unless declining)").fill("Declining");
  await popup.getByRole("button", { name: "Decline" }).click();
  await expect
    .poll(async () => (await readInvoices(gm)).some((row) => row.status === "denied"))
    .toBe(true);
  await form.getByRole("button", { name: "Send to 2 recipients" }).click();
  await expect(form).toBeHidden();
  for (const invoice of await readInvoices(gm))
    expect(invoice.history.events.filter((row) => row.type === "reminder")).toHaveLength(
      invoice.status === "denied" ? 0 : 1,
    );
});
