import { expect } from "@playwright/test";

export function transactionReview(composer) {
  return composer.page().getByRole("dialog", { name: "Review transaction" });
}

export async function expectCharge(composer, amount) {
  await expect(transactionReview(composer).locator("[data-charge-ratio]").first()).toContainText(
    amount + "/",
  );
}
export async function backToEdit(composer) {
  await transactionReview(composer).getByRole("button", { name: "Back to edit" }).click();
}
