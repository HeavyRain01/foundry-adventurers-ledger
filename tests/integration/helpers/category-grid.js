import { expect } from "@playwright/test";
import { dragWithHeader } from "./drag-header.js";
import { captureManagerUI } from "./manager.js";

export async function verifyCategoryBadge(card) {
  const badge = card.locator(".invoices-category-label").first();
  await expect(badge).toHaveCSS("background-color", "rgb(38, 51, 65)");
  await expect(badge).toHaveCSS("border-inline-start-width", "4px");
  await expect(badge).toHaveCSS("border-radius", "12px");
}

export async function checkCategoryGrid(manager, gm, info) {
  const categories = manager.locator("[data-manager-panel=categories]");
  const services = manager.locator("[data-manager-panel=catalog]");
  await categories.getByRole("button", { name: "New Category" }).click();
  const editor = categories.getByRole("form");
  await editor.getByRole("textbox", { name: "Name", exact: true }).fill("Routes");
  await editor.locator("[contenteditable=true]").fill("Road and river transport");
  await editor.getByRole("button", { name: "Create Category" }).click();
  await expect(categories.getByRole("button", { name: "Start transaction" })).toBeDisabled();
  await categories.getByRole("button", { name: "Edit Routes" }).click();
  await editor.getByRole("textbox", { name: "Name", exact: true }).fill("Cancelled");
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await gm.getByRole("button", { name: "Discard changes", exact: true }).click();
  await categories.getByRole("button", { name: "Edit Routes" }).click();
  await editor.getByRole("textbox", { name: "Name", exact: true }).fill("Local deliveries");
  await editor.getByRole("button", { name: "Save changes" }).click();
  await expect(categories.getByRole("heading", { name: "Local deliveries" })).toBeVisible();
  await categories.getByRole("button", { name: "Categories", exact: true }).click();
  const category = categories
    .locator("[data-category-card]")
    .filter({ hasText: "Local deliveries" });
  const card = services.locator("[data-service-card]").filter({ hasText: "Stable hire" });
  await attachFromCard(gm, info, category, card);
  await category.getByRole("button", { name: "Delete Local deliveries" }).click();
  const removal = gm.getByRole("dialog", { name: "Delete Local deliveries?" });
  await expect(removal.getByText("Local deliveries will be removed from 1 service.")).toBeVisible();
  await removal.getByRole("button", { name: "Delete Category" }).click();
  await expect(category).toHaveCount(0);
  await expect(card.locator(".invoices-category-label strong")).toHaveCount(0);
}

export async function confirmAssignment(gm) {
  const confirmation = gm.getByRole("dialog", { name: "Assign category" });
  await confirmation.getByRole("button", { name: "Assign category" }).click();
  await expect(confirmation).toBeHidden();
}

async function attachFromCard(gm, info, category, card) {
  const handle = category.locator("[data-catalog-drag]");
  const confirmation = gm.getByRole("dialog", { name: "Assign category" });
  await dragWithHeader(handle, card);
  await captureManagerUI(gm, info, "category-over-service-confirm");
  await expect(
    confirmation.getByText("Set Local deliveries as the category for Stable hire?"),
  ).toBeVisible();
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(category.getByText("0 services")).toBeVisible();
  await handle.dragTo(card);
  await confirmation.press("Escape");
  await expect(confirmation).toHaveCount(0);
  await expect(card.locator("h3 button")).toBeFocused();
  await handle.dragTo(card);
  await confirmAssignment(gm);
  await expect(category.getByText("1 service")).toBeVisible();
  await expect(card.locator(".invoices-category-label strong")).toHaveText(["Local deliveries"]);
  await handle.dragTo(card);
  await expect(confirmation).toHaveCount(0);
}

export async function openCatalogPanes(manager) {
  await manager.getByLabel("Layouts", { exact: true }).click();
  await manager.getByRole("button", { name: "Three columns" }).click();
  await manager.getByLabel("Pane 1 destination").locator('[value="catalog"]').click();
  await manager.getByLabel("Pane 2 destination").locator('[value="categories"]').click();
  await manager.getByLabel("Pane 3 destination").locator('[value="places"]').click();
}

export async function verifyDefault(card, pane) {
  const action = card.getByRole("button", { name: "Set default for Transport" });
  await action.hover();
  await expect(pane.page().locator("#tooltip")).toHaveText("Make default");
  await pane.page().mouse.move(0, 0);
  await expect(pane.page().locator("#tooltip")).not.toHaveClass(/active/);
  await action.focus();
  await expect(pane.page().locator("#tooltip")).toHaveClass(/active/);
  await action.press("Enter");
  await expect(card.locator(".invoices-category-card__default")).toHaveText("Default");
  await expect(card.locator("h3 button")).toBeFocused();
  await expect(pane.getByRole("button", { name: "Set default for General" })).toBeVisible();
}
