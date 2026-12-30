import { expect } from "@playwright/test";
import { selectEntry } from "../helpers/catalog-choice.js";

export async function editServiceCategory(form, manager, info) {
  const target = form.locator("[data-category-target]");
  const source = manager.locator("[data-category-card]").filter({ hasText: "Stables" });
  await source.locator("[data-catalog-drag]").dragTo(target);
  await expect(target).toHaveText("Stables");
  await compareAssignedCategory(target, form);
  await form.getByRole("button", { name: "Remove category Stables" }).click();
  await expect(target).toBeFocused();
  await target.press("Enter");
  const browser = form.getByRole("dialog", { name: "Choose category" });
  await browser.getByRole("searchbox").fill("not-a-category");
  await expect(browser.getByRole("status")).toBeVisible();
  await browser.press("Escape");
  await expect(target).toBeFocused();
  await selectEntry(form, "Category", "Stables");
  await form
    .locator("[data-service-category]")
    .screenshot({ path: info.outputPath("service-category-assigned.png") });
}

async function compareAssignedCategory(target, form) {
  const label = target.locator(".invoices-category-label");
  await expect(label.locator("img")).toBeVisible();
  const icon = await label.locator("img").getAttribute("src");
  const color = await label.evaluate((element) => getComputedStyle(element).borderInlineStartColor);
  await target.hover();
  await expect(form.page().locator("#tooltip")).toHaveText(
    "Drop a category here or click to search.",
  );
  await target.press("Enter");
  const browser = form.getByRole("dialog", { name: "Choose category" });
  const selected = browser.locator('[aria-pressed="true"] .invoices-category-label');
  await expect(selected.locator("img")).toHaveAttribute("src", icon);
  await expect(selected).toHaveCSS("border-inline-start-color", color);
  await browser.press("Escape");
  await expect(target).toBeFocused();
}
