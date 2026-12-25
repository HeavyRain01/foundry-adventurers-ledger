import { test, expect } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { guidedPane, capture } from "./helpers/guided.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { sizeComposePane } from "./helpers/compose-pane.js";
import { chooseServiceImage } from "./helpers/catalog.js";
import { dropPriceItem } from "./helpers/payment.js";

async function openExchange(gm) {
  const { actorId, payerId } = await seedActor(gm);
  const host = await guidedPane(gm, 2128);
  await host.locator("[name=title]").fill("Dinner at the Kingfisher");
  await host.locator("[data-purpose] [value=exchange]").check();
  await capture(host, "quote");
  await host.locator("[data-guide-next]").click();
  await chooseRecipient(host, actorId, payerId);
  await host.locator("[data-guide-next]").click();
  await host.locator("[data-catalog-prices] [data-currency-label=gp]").fill("5");
  return host;
}

async function includeElectrum(host, enabled) {
  await host.locator("[data-quote-policy]").click();
  const menu = host.page().locator("dialog.invoices-quote-conversion-menu");
  await menu.getByRole("checkbox", { name: /Electrum/ }).setChecked(enabled);
  await menu.locator("[data-apply]").click();
  await expect(host.locator("[data-quote-policy]")).toBeFocused();
}

async function chargeItems(host) {
  const items = await host.page().evaluate(async () => {
    const docs = await foundry.documents.Item.createDocuments(
      ["Guild seal", "Meal ticket", "Copper token"].map((name) => ({ name, type: "loot" })),
    );
    return docs.map((item) => item.uuid);
  });
  for (const uuid of items) await dropPriceItem(host, uuid);
  const price = host.locator("[data-catalog-prices]");
  const tiles = price.locator(".invoices-transaction-item");
  await expect(tiles).toHaveCount(3);
  await capture(host, "price");
  const tops = await tiles.evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().y));
  expect(new Set(tops).size).toBe(1);
  await checkEditor(host, price);
  expect((await tiles.first().locator("img").boundingBox()).width).toBeGreaterThanOrEqual(100);
}

async function checkEditor(host, editor) {
  const panel = await editor.boundingBox();
  const summary = await host.locator("[data-draft-summary]").boundingBox();
  expect(panel.width).toBeCloseTo(1632, 0);
  expect(summary.y).toBeGreaterThan(panel.y + panel.height);
  expect(summary.x).toBeCloseTo(panel.x, 0);
  const fields = editor.locator("[data-currency-amount]:visible");
  const first = await fields.first().boundingBox();
  const last = await fields.last().boundingBox();
  expect(first.height).toBeGreaterThanOrEqual(56);
  expect(first.x - panel.x).toBeCloseTo(panel.x + panel.width - last.x - last.width, 0);
  const drop = await editor.locator("[data-term-drop]").boundingBox();
  expect(drop.height).toBeGreaterThanOrEqual(84);
  for (const selector of ["[data-purpose] span", "[data-quote-policy]", "[data-guide-next]"]) {
    const control = await host.locator(selector).first().boundingBox();
    expect(control.height).toBeGreaterThanOrEqual(56);
  }
}

async function checkArtwork(host) {
  const field = host.locator("[data-quote-artwork]");
  await chooseServiceImage(field, "icons/svg/coins.svg");
  await expect(host.page().locator("#file-picker")).toBeHidden();
  await capture(host, "presentation");
  const box = await field.locator("[data-service-image-preview]").boundingBox();
  expect(box.width).toBeGreaterThan(700);
  expect(box.height).toBeGreaterThanOrEqual(300);
  const note = await host.locator("[data-quote-description]").boundingBox();
  expect(box.x).toBeGreaterThan(note.x + note.width);
  for (const width of [740, 356]) {
    await sizeComposePane(host, width);
    await capture(host, "presentation-" + width);
    const preview = await field.locator("[data-service-image-preview]").boundingBox();
    expect(preview.width).toBeGreaterThan(300);
    expect(preview.height).toBeGreaterThan(130);
  }
  await field.locator("[data-restore-image]").click();
  await sizeComposePane(host, 2128);
}

async function checkRewardCurrencies(host) {
  const rewards = host.locator("[data-rewards]");
  const extra = rewards.locator("[data-currency-label=ep]");
  await expect(extra).toBeHidden();
  await includeElectrum(host, true);
  await expect(extra).toBeVisible();
  await includeElectrum(host, false);
  await expect(extra).toBeHidden();
  const silver = rewards.locator("[data-currency-label=sp]");
  await silver.fill("2");
  const eye = rewards.locator(".invoices-currency-amount [data-secret-reward]:visible");
  const amount = await silver.boundingBox();
  expect((await eye.boundingBox()).x).toBeGreaterThan(amount.x + amount.width);
  await eye.check();
  await expect(eye).toBeChecked();
  await eye.uncheck();
  await checkEditor(host, rewards);
  await capture(host, "rewards");
  await sizeComposePane(host, 356);
  await checkNarrowRewards(host, rewards, silver, eye);
}

async function checkNarrowRewards(host, rewards, silver, eye) {
  await expect(rewards.locator("[data-currency-amount]:visible")).toHaveCount(3);
  await expect(rewards.getByRole("combobox", { name: "Add currency" })).toHaveCount(0);
  await expect(rewards.locator("[data-currency-label=ep]")).toBeHidden();
  const icon = await eye.boundingBox();
  const field = await silver.boundingBox();
  const next = await host.locator("[data-guide-next]").boundingBox();
  const review = await host.locator("[data-guide-review]").boundingBox();
  expect(review.y).toBeGreaterThan(next.y + next.height);
  expect(review.width).toBeGreaterThan(300);
  expect(icon.x).toBeGreaterThan(field.x + field.width);
  expect(icon.y).toBeCloseTo(field.y, -1);
  expect(icon.width).toBeGreaterThanOrEqual(40);
  await eye.check();
  await eye.uncheck();
  await silver.clear();
  await expect(eye).toHaveCount(0);
  await expect(silver).toBeVisible();
  await silver.fill("2");
  await capture(host, "rewards-narrow");
}

test("Wide Guided edits three items, currency visibility and invoice artwork", async ({
  world: { gm },
}) => {
  const host = await openExchange(gm);
  await chargeItems(host);
  await host.locator("[data-guide-next]").click();
  await checkRewardCurrencies(host);
  await sizeComposePane(host, 740);
  await host.locator("[data-guide-back]").click();
  await capture(host, "price-medium");
  expect((await host.locator("[data-catalog-prices]").boundingBox()).width).toBeGreaterThan(660);
  await sizeComposePane(host, 2128);
  await host.locator("[data-guide-next]").click();
  await host.locator("[data-guide-next]").click();
  await checkArtwork(host);
  await host.locator("[data-guide-next]").click();
  await capture(host, "delivery");
  const timing = await host.locator("[data-schedule-mode]").boundingBox();
  const alert = await host.locator("[data-player-alert]").boundingBox();
  expect(timing.width).toBeGreaterThan(700);
  expect(alert.y).toBeCloseTo(timing.y, 0);
  expect((await host.locator("[data-guided-footer]").boundingBox()).y).toBeGreaterThan(
    timing.y + timing.height,
  );
  await expect(host.locator("[data-guide-next]")).toBeEnabled();
});
