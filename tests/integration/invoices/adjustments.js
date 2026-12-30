import { catalogRecord } from "../helpers/service-list.js";
import { matchPaneWidth } from "../helpers/place-detail.js";
import { expect } from "@playwright/test";

export async function filterAttachments(form) {
  const filter = form.locator("[data-changes-only]");
  const variation = form.locator("[data-place-variant-row]");
  await expect(filter).toBeChecked();
  await expect(variation).toBeHidden();
  const price = form.locator("[data-adjustment=price] [data-percent]");
  await price.fill("0");
  await expect(variation).toBeVisible();
  await price.fill("-1");
  await expect(form.locator("[data-filter-empty]")).toBeVisible();
  await price.fill("-50");
  await filter.uncheck();
  await expect(variation).toBeVisible();
  const search = form.locator("[data-attachment-filters] input[type=search]");
  await search.fill("eXpre");
  await expect(variation).toBeVisible();
  await expect(form.locator("[data-adjusted-price]").first()).toBeHidden();
  await search.fill("not present");
  await expect(form.locator("[data-filter-empty]")).toBeVisible();
  await search.fill("courier");
  await expect(variation).toBeVisible();
  await search.fill("");
}

export async function verifyAttachmentEditors(form, info) {
  const editor = form.locator(".invoices-variation-editor");
  await form.getByRole("button", { name: "Edit Courier", exact: true }).click();
  await form.page().getByText("Save and continue", { exact: true }).click();
  await expect(editor).toBeVisible();
  await expect(editor.locator("[data-adjustment]")).toHaveCount(0);
  await editor.screenshot({ path: info.outputPath("attachment.png") });
  await editor.locator("[data-variation-cancel]").click();
  await form.getByRole("button", { name: "Edit Express", exact: true }).click();
  await expect(editor.locator("[data-variation-mode=price]")).toHaveValue("custom");
  await expect(editor.locator("[data-adjustment]")).toHaveCount(0);
  await editor.screenshot({ path: info.outputPath("variation.png") });
  await matchPaneWidth(form.locator("xpath=ancestor::*[@data-manager-panel][1]"), form.page(), 452);
  await editor.screenshot({ path: info.outputPath("variation-452.png") });
  expect(await editor.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await editor.locator("[data-variation-apply]").click();
  await expect(form.locator("[data-adjusted-price]").last()).toContainText(/Fixed.*3/);
  await form.locator("[data-changes-only]").check();
}

export async function verifyVariation(pane) {
  const picker = pane.locator("[data-quote-field=variantId]");
  const browser = pane.locator("[data-quote-browser]");
  const price = pane.locator("[data-adjustment=price]");
  await picker.click();
  await browser.locator("[data-quote-result]").filter({ hasText: "Express" }).click();
  await expect(price.locator("[data-percent]")).toHaveValue("0%");
  await expect(price).toContainText("Fixed");
  await price.locator("[data-percent]").fill("100");
  await expect(price).toContainText("3 → 6");
  await price.locator("[data-reset-percent]").click();
  await expect(price.locator("[data-percent]")).toHaveValue("0%");
  await picker.click();
  await browser.locator('[data-quote-result=""]').click();
  await expect(price.locator("[data-percent]")).toHaveValue("−50%");
}

export async function seedPlace(gm, serviceId, tender, name) {
  const variant = { kind: "variant", serviceId, name: "Express", terms: {} };
  const variantId = await catalogRecord(gm, variant);
  const price = ["gp", "sp", "cp"].map((unit) => ({
    tender: tender.replace("gp", unit),
    amount: 3,
  }));
  const overrides = [
    {
      id: "expressLocalRate",
      variantId,
      name: "Express",
      terms: { price },
      adjustments: { price: { percent: 100 } },
    },
  ];
  const attachment = {
    id: "guildCourierLink",
    serviceId,
    name,
    terms: {},
    adjustments: { price: { percent: -25 } },
  };
  await catalogRecord(gm, {
    version: 4,
    kind: "place",
    name: "Guild Hall",
    links: [{ attachment, overrides }],
  });
}
