import { expect, test } from "./helpers/world.js";
import { addNamedEntry, addParameter, openCatalog, selectEntry } from "./helpers/catalog.js";
import { openComposePane } from "./helpers/compose-pane.js";
import { matchPaneWidth } from "./helpers/place-detail.js";
import { incoming, seedActor } from "./helpers/invoice.js";
import { seedDndItems } from "./helpers/payment.js";
import { dropCatalogDocument } from "./helpers/catalog.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { transactionReview } from "./helpers/review.js";

async function enterExpression(form, info) {
  const page = form.page();
  await addParameter(form, "nights", "number");
  const price = form.locator(
    '[data-catalog-prices] .invoices-currency-amount:has([data-currency-label="gp"])',
  );
  const panel = page.getByRole("dialog", { name: "Edit expression" });
  await price.locator("input").fill("5");
  await price.locator("[data-expression-trigger]").click();
  const text = panel.locator("textarea");
  await text.fill("5 * @night");
  await expect(panel.locator("[data-expression-apply]")).toBeDisabled();
  await panel.screenshot({ path: info.outputPath("invalid.png") });
  await text.press("Escape");
  await expect(price.locator("input")).toHaveValue("5");
  await matchPaneWidth(page.locator("[data-manager-panel=catalog]:visible"), page, 452);
  await price.locator("[data-expression-trigger]").press("Enter");
  await text.fill("5 * ");
  await panel.getByRole("button", { name: "@nights" }).click();
  await panel.locator("[data-sample]").fill("3");
  await expect(panel.locator("output")).toHaveText("15 gp");
  await panel.screenshot({ path: info.outputPath("sample.png") });
  await panel.locator("[data-expression-apply]").click();
  await expect(price.locator("input")).toHaveValue("5 * @nights");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page
    .locator("#notifications .notification")
    .filter({ hasText: /requires a screen resolution/i })
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
}

test("A service amount can be tested, cancelled, saved and quoted", async ({ world }, info) => {
  const seed = await seedActor(world.gm);
  const manager = await openCatalog(world.gm);
  await matchPaneWidth(manager.locator("[data-manager-panel=catalog]:visible"), world.gm, 326);
  const warning = world.gm
    .locator("#notifications .notification")
    .filter({ hasText: /requires a screen resolution/i });
  await warning
    .first()
    .waitFor({ state: "visible", timeout: 2000 })
    .catch(() => {});
  await warning.evaluateAll((notes) => notes.forEach((note) => note.click()));
  await expect(warning).toHaveCount(0);
  await addNamedEntry(manager, "Service", "Stay", (form) => enterExpression(form, info));
  const pane = await openComposePane(world.gm);
  await pane.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(pane, "Service", /^Stay/);
  await chooseRecipient(pane, seed.actorId, seed.payerId);
  await pane.getByLabel("nights", { exact: true }).fill("3");
  await pane.getByRole("button", { name: "Review transaction" }).click();
  await expect(transactionReview(pane)).toContainText("15");
});

async function configureReward(form, source, info) {
  await addParameter(form, "parcels", "number");
  await dropCatalogDocument(form.locator("[data-reward-drop]"), source);
  const reward = form.locator("[data-reward-lines]");
  await reward.locator("[data-expression-trigger]").click();
  const panel = form.page().getByRole("dialog", { name: "Edit expression" });
  await panel.locator("textarea").fill("@parcels / 2");
  await panel.locator("[data-sample]").fill("5");
  await expect(panel.locator("output")).toHaveText("2.5 → 3 items");
  await panel.screenshot({ path: info.outputPath("item.png") });
  await panel.locator("[data-expression-apply]").click();
  await form.page().setViewportSize({ width: 1440, height: 1000 });
  await form
    .page()
    .locator("#notifications .notification")
    .filter({ hasText: /requires a screen resolution/i })
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
  await addParameter(form, "cost", "inlineRoll");
  await form.getByRole("textbox", { name: "Formula at delivery" }).fill("1d1 + 1");
  await form.locator('[data-catalog-prices] [data-currency-label="gp"]').fill("@cost * 2");
}

test("Item rewards and rolled charges are calculated when delivered", async ({ world }, info) => {
  const seed = await seedActor(world.gm);
  const { source } = await seedDndItems(world.gm, seed.actorId);
  const payer = await world.open("Payer");
  const manager = await openCatalog(world.gm);
  await matchPaneWidth(manager.locator("[data-manager-panel=catalog]:visible"), world.gm, 326);
  await addNamedEntry(manager, "Service", "Exchange", (form) =>
    configureReward(form, source, info),
  );
  const pane = await openComposePane(world.gm);
  await pane.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(pane, "Service", /^Exchange/);
  await chooseRecipient(pane, seed.actorId, seed.payerId);
  await pane.getByLabel("parcels", { exact: true }).fill("5");
  await pane.getByRole("button", { name: "Review transaction" }).click();
  const review = transactionReview(pane);
  await expect(review.locator("[data-roll-formula]")).toHaveText("@cost * 2");
  await review.locator("[data-player-alert] input[value=open]").check();
  await review.getByRole("button", { name: "Send to 1 recipient" }).click();
  const invoice = incoming(payer);
  await expect(invoice.locator(".invoices-reward-indicator strong")).toHaveText("+3");
  await expect(invoice.locator("[data-charge-ratio]")).toHaveText(/^4\//);
});
