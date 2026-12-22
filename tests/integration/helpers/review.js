import { expect } from "@playwright/test";

export function transactionReview(composer) {
  return composer.page().locator(".invoices-review-page:visible");
}

export async function expectCharge(composer, amount) {
  await expect(transactionReview(composer).locator("[data-charge-ratio]").first()).toHaveText(
    new RegExp("^" + String(amount).replace(".", "\\.") + "/"),
  );
}
export async function backToEdit(composer) {
  await transactionReview(composer).getByRole("button", { name: "Back to edit" }).click();
}

export async function sendAndOpen(review, action) {
  await review.locator("[data-player-alert] input[value=open]").check();
  await review.getByRole("button", { name: action }).click();
}
