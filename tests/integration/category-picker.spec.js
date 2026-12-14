import { setCustomDescription } from "./helpers/quote-description.js";
import { sizeComposePane } from "./helpers/compose-pane.js";
import { seedActor } from "./helpers/invoice.js";
import { catalogRecord } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

const longCategory = "Таверны и питание";

async function resize(app, width) {
  await sizeComposePane(app, width);
}

async function openDetails(gm, additional = 20) {
  await seedActor(gm);
  if (additional) {
    const names = [
      "General",
      "Transport",
      "Deliveries",
      "Lodging",
      "Ночлег и постой",
      longCategory,
      "Supplies",
      ...Array.from({ length: 17 }, (_, index) => "Guild district " + (index + 1)),
    ];
    for (const name of names.slice(0, additional + 4))
      await catalogRecord(gm, {
        kind: "category",
        name,
        color: "#82aae4",
        image: "icons/svg/coins.svg",
      });
  }
  await gm.evaluate(() =>
    game.modules
      .get("adventurers-ledger")
      .api.openComposer()
      .then(() => true),
  );
  return gm.locator('[data-manager-panel="compose"]');
}

async function chooseFromBrowser(dialog, browse, inline) {
  await browse.click();
  const search = dialog.getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill("no such category");
  await expect(dialog.getByRole("status")).toHaveText("No matching categories");
  await search.press("Escape");
  await expect(browse).toBeFocused();
  await browse.click();
  await search.fill("SUPPL");
  await dialog.getByRole("button", { name: "Supplies" }).click();
  await expect(inline.getByRole("button", { name: "Supplies" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
}

test("custom quote shows tinted category choices and searches its overflow", async ({
  world,
}, info) => {
  const { gm } = world;
  const app = await openDetails(gm);
  const details = app.locator(".invoices-transaction-details");
  const inline = details.locator("[data-inline-categories]");
  const browse = inline.getByRole("button", { name: /All .* categories/ });
  const dialog = details.getByRole("dialog");
  const editor = details.locator("[data-description-saved]");
  await setCustomDescription(details, "Passage across the Pontar.");
  await resize(app, 820);
  await expect(inline.locator("[data-category-choice]:visible")).toHaveCount(9);
  await details.screenshot({ path: info.outputPath("wide.png") });
  await chooseFromBrowser(dialog, browse, inline);
  await resize(app, 322);
  await expect(inline.locator("[data-category-choice]:visible")).toHaveCount(3);
  await expect(inline.getByRole("button", { name: "Supplies" })).toBeVisible();
  await details.screenshot({ path: info.outputPath("narrow.png") });
  await browse.click();
  await dialog.screenshot({ path: info.outputPath("browse.png") });
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(editor).toHaveText("Passage across the Pontar.");
});

test("ten categories fit inline and selects a category for the quote", async ({ world }, info) => {
  const app = await openDetails(world.gm, 6);
  await resize(app, 1100);
  const details = app.locator(".invoices-transaction-details");
  const transport = details.getByRole("button", { name: "Transport" });
  await expect(
    details.locator("[data-inline-categories] [data-category-choice]:visible"),
  ).toHaveCount(10);
  await expect(details.locator("[data-browse-categories]")).toBeHidden();
  await expect(details.getByRole("button", { name: "Edit description" })).toBeVisible();
  await transport.click();
  await expect(details.locator("[name=categoryId]")).toHaveValue(
    await transport.getAttribute("data-category-choice"),
  );
  await setCustomDescription(details, "Passage across the Pontar.");
  await details.screenshot({ path: info.outputPath("inline.png") });
});

test("a wrapped category name and its selection mark fit the button", async ({ world }, info) => {
  const app = await openDetails(world.gm, 6);
  const details = app.locator(".invoices-transaction-details");
  const inline = details.locator("[data-inline-categories]");
  await resize(app, 1100);
  const choice = inline.getByRole("button", { name: longCategory, exact: true });
  await choice.focus();
  await choice.press("Space");
  await expect(choice).toHaveAttribute("aria-pressed", "true");
  await checkWrappedChoice(choice);
  await inline.screenshot({ path: info.outputPath("wide-long-category.png") });
  await resize(app, 322);
  await checkWrappedChoice(choice);
  await inline.screenshot({ path: info.outputPath("narrow-long-category.png") });
});

async function checkWrappedChoice(choice) {
  await expect(choice).toBeVisible();
  const geometry = await choice.evaluate((button) => {
    const label = button.querySelector(".invoices-category-label");
    const range = document.createRange();
    range.selectNode(label.lastChild);
    const text = range.getBoundingClientRect();
    const mark = button.querySelector(".fa-check").getBoundingClientRect();
    const bounds = button.getBoundingClientRect();
    return {
      wraps: range.getClientRects().length > 1,
      fits: text.top >= bounds.top && text.bottom <= bounds.bottom,
      markFits: mark.left >= text.right && mark.right <= bounds.right,
    };
  });
  expect(geometry).toEqual({ wraps: true, fits: true, markFits: true });
}
