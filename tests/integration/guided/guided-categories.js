import { expect } from "../helpers/world.js";
import { capture } from "./guided.js";
import { sizeComposePane } from "../helpers/compose-pane.js";

async function checkDialog(dialog, width) {
  const box = await dialog.boundingBox();
  const viewport = dialog.page().viewportSize();
  expect(box.width).toBeCloseTo(width, 0);
  expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(1);
  expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThan(1);
  const cards = dialog.locator("[data-category-choice]");
  const first = await cards.first().boundingBox();
  const second = await cards.nth(1).boundingBox();
  expect(first.height).toBeGreaterThanOrEqual(84);
  expect(first.y === second.y).toBe(width === 632);
  await capture(dialog, "categories-" + width);
}

async function checkNarrow(host, browse, dialog, search) {
  await sizeComposePane(host, 326);
  await browse.press("Enter");
  await expect(search).toHaveValue("");
  await checkDialog(dialog, 326);
  await search.press("Escape");
  await expect(browse).toBeFocused();
}

export async function chooseCategory(host) {
  const browse = host.locator("[data-browse-categories]");
  await browse.press("Enter");
  const dialog = host.getByRole("dialog");
  const search = dialog.getByRole("searchbox");
  await expect(search).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Meals" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await checkDialog(dialog, 632);
  await search.fill("zzzz");
  await expect(dialog.getByRole("status")).toHaveText("No matching categories");
  await capture(dialog, "no-categories");
  await dialog.locator("[data-quote-clear]").click();
  await expect(search).toBeFocused();
  await search.fill("trans");
  await expect(dialog.locator("[data-category-choice]:visible")).toHaveCount(1);
  await capture(dialog, "filtered-category");
  await dialog.getByRole("button", { name: "Transport" }).press("Enter");
  await expect(browse).toBeFocused();
  await expect(host.locator("[data-inline-categories] [aria-pressed=true]")).toHaveText(
    /Transport/,
  );
  await checkNarrow(host, browse, dialog, search);
}
