import { paneBack } from "./helpers/pane-back.js";
import { dropPriceItem, seedDndItems } from "./helpers/payment.js";
import { openCatalog } from "./helpers/catalog.js";
import { history, seedActor } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { seedEffect, seedServices } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

async function verifyHistory(gm) {
  const panel = await history(gm);
  await panel
    .locator(".invoices-history-record-card__title")
    .filter({ hasText: "Evening delivery" })
    .click();
  const recipients = panel.locator("[data-history-recipient]");
  await expect(recipients).toHaveCount(2);
  for (const user of ["Payer", "Bystander"]) {
    await recipients.filter({ hasText: user }).click();
    await expect(panel.locator(".invoices-history-record")).toContainText(user);
    await (await paneBack(panel)).click();
  }
}
test("catalog-prefilled unified Service quote sends reviewed terms to both recipients and reopens each from History", async ({
  world,
}) => {
  const { gm } = world;
  const { actorId, payerId, bystanderId } = await seedActor(gm, { shared: true });
  await seedEffect(gm, actorId);
  const { serviceId } = await seedServices(gm, actorId);
  const manager = await openCatalog(gm);
  await manager
    .locator('[data-service-card="' + serviceId + '"]')
    .getByRole("button", { name: "Start transaction" })
    .click();
  const form = gm.locator('[data-manager-panel="compose"]');
  await expect(form.locator("[name=serviceId]")).toHaveValue(serviceId);
  await overrideQuote(form, actorId);
  await chooseRecipient(form, actorId, payerId);
  await chooseRecipient(form, actorId, bystanderId);
  await form.getByLabel("parcel", { exact: true }).fill("3");
  await form.getByRole("radio", { name: "Custom quote", exact: true }).check();
  await expect(form.locator("[data-recipient-total]")).toContainText("2 selected");
  await form.getByRole("radio", { name: "Service quote", exact: true }).check();
  await expect(form.getByLabel("parcel", { exact: true })).toHaveValue("3");
  await form.getByRole("button", { name: "Review transaction" }).click();
  await confirmServiceReview(gm);
  await expect(form).toBeHidden();
  await verifyHistory(gm);
});

async function overrideQuote(form, actorId) {
  const title = form.getByLabel("Transaction name", { exact: true });
  await expect(title).toHaveValue("Courier");
  await title.fill("");
  await title.press("Tab");
  await expect(title).toHaveValue("Courier");
  await title.fill("Evening delivery");
  const gp = '[data-currency-amount*="system.currency.gp"]';
  await form.locator("[data-catalog-prices]").locator(gp).fill("2");
  await form.locator("[data-rewards]").locator(gp).fill("1");
  const { source } = await seedDndItems(form.page(), actorId);
  await dropPriceItem(form, source);
  await form.locator("[data-rewards] [data-term-drop]").click();
  const picker = form.page().locator('[name="itemUuid"]');
  await picker.fill(source);
  await picker.press("Enter");
  await expect(form.locator("[data-reward-label]")).toHaveText("Guild Voucher");
}

async function confirmServiceReview(gm) {
  const review = gm.getByRole("dialog", { name: "Review transaction" });
  await expect(review.getByText("Evening delivery", { exact: true })).toBeVisible();
  await expect(review.locator("[data-charge-ratio]").first()).toContainText("5/");
  await expect(review.locator("[data-charge-ratio]")).toHaveCount(2);
  await expect(review.locator(".invoices-reward-indicator")).toHaveCount(3);
  await review.getByRole("button", { name: "Send to 2 recipients" }).click();
}
