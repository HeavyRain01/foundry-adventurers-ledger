import { selectPlaceService } from "../helpers/place-switch.js";
import { addParameter, addServiceCurrency, saveEntry } from "../helpers/catalog.js";
import { fillRewards } from "../helpers/rewards.js";
import { expect } from "../helpers/world.js";
import { openManager } from "../helpers/manager.js";
import { captureUI } from "../helpers/evidence.js";
import { matchPaneWidth } from "../helpers/place-detail.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { transactionReview, expectCharge } from "../helpers/review.js";

async function customTerms(editor, price, reward) {
  await editor.getByRole("combobox", { name: "Price", exact: true }).selectOption("custom");
  const columns = editor.locator("[data-catalog-prices] [data-currency-columns]");
  await addServiceCurrency(editor, (await columns.count()) ? "crown" : "Crown", price);
  await editor.getByRole("combobox", { name: "Rewards", exact: true }).selectOption("custom");
  await fillRewards(editor, [["Oren", reward]]);
}

async function createService(ledger, info) {
  await ledger.getByRole("button", { name: "Services", exact: true }).click();
  await ledger.getByRole("button", { name: "New Service", exact: true }).click();
  const form = ledger.getByRole("form", { name: /^(New|Edit) Service$/ });
  await form.getByLabel("Name", { exact: true }).fill("Guild courier");
  await addParameter(form, "price", "number");
  await addServiceCurrency(form, "crown", "1.25");
  await fillRewards(form, [["Oren", 0.5]]);
  const panel = ledger.locator("[data-manager-panel=catalog]:visible");
  await matchPaneWidth(panel, ledger.page(), 1000);
  await captureUI(ledger.page(), info, "fractional-service");
  await form.getByRole("button", { name: "Add variation", exact: true }).click();
  await form.page().locator(".invoices-draft-dialog [value=save]").click();
  const editor = form.locator(".invoices-variation-editor");
  await editor.getByLabel("Name", { exact: true }).fill("Express");
  await customTerms(editor, "1.25", 0.25);
  await matchPaneWidth(panel, ledger.page(), 960);
  await captureUI(ledger.page(), info, "fractional-variation");
  await addServiceCurrency(editor, "crown", "@price");
  await editor.getByRole("button", { name: "Save changes" }).click();
  await saveEntry(form);
}

async function createPlace(ledger, info) {
  await ledger.getByRole("button", { name: "Places", exact: true }).click();
  await ledger.getByRole("button", { name: "New Place", exact: true }).click();
  const form = ledger.getByRole("form", { name: /^(New|Edit) Place$/ });
  await form.getByLabel("Name", { exact: true }).fill("Guild hall");
  await selectPlaceService(form, "Guild courier");
  await form.locator("[data-place-disclosure]").click();
  await form.getByRole("button", { name: "Edit Express" }).click();
  await form.page().locator(".invoices-draft-dialog [value=save]").click();
  const editor = form.locator(".invoices-variation-editor");
  await customTerms(editor, "1.25", 0.5);
  await matchPaneWidth(ledger.locator("[data-manager-panel=places]:visible"), ledger.page(), 1072);
  await captureUI(ledger.page(), info, "fractional-place-override");
  await editor.getByRole("button", { name: "Save changes" }).click();
  await saveEntry(form);
}

async function verifyParameter(ledger, actorId) {
  const service = ledger.locator("[data-service-card]").filter({ hasText: "Guild courier" });
  await service.locator("h3 button").click();
  await ledger.getByRole("button", { name: "Express", exact: true }).click();
  await ledger.getByRole("button", { name: "Start transaction for Express" }).click();
  const quote = ledger.locator("[data-manager-panel=compose]:visible");
  await chooseRecipient(quote, actorId);
  await quote.getByLabel("price", { exact: true }).fill("0.29");
  await quote.getByRole("button", { name: "Review transaction" }).click();
  await expectCharge(quote, 0.29);
  await transactionReview(quote).getByRole("button", { name: "Send to 1 recipient" }).click();
  await expect(transactionReview(quote)).toBeHidden();
}

export async function fractionalCatalog(gm, actorId, info) {
  const ledger = await openManager(gm);
  await createService(ledger, info);
  await verifyParameter(ledger, actorId);
  await createPlace(ledger, info);
  await ledger.getByRole("button", { name: /^Guild hall \(/ }).click();
  await ledger
    .locator("[data-manager-panel=places]:visible .invoices-place-detail .invoices-summary-link")
    .click();
  await ledger.getByRole("button", { name: "Start transaction for Express" }).click();
  const form = ledger.locator("[data-manager-panel=compose]:visible");
  await chooseRecipient(form, actorId);
  await form.getByLabel("price", { exact: true }).fill("1.25");
  const crown = form.locator('[data-catalog-prices] [data-currency-label="Crown"]');
  const oren = form.locator('[data-rewards] [data-currency-label="Oren"]');
  await expect(crown).toHaveValue("1.25");
  await expect(oren).toHaveValue("0.5");
  await crown.fill("0.25");
  await fillRewards(form, [["Oren", 0.1]]);
  await matchPaneWidth(form, gm, 1100);
  await captureUI(gm, info, "fractional-quote-override");
  await form.getByRole("button", { name: "Review transaction" }).click();
  await expectCharge(form, 0.25);
  await expect(transactionReview(form).locator(".invoices-reward-indicator")).toContainText([
    "+0.1",
  ]);
}
