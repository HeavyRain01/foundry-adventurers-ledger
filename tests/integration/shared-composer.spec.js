import { test, expect } from "./helpers/world.js";
import { sizeComposePane } from "./helpers/compose-pane.js";
import {
  createService,
  expectPricingPlacement,
  checkPricingDraft,
} from "./helpers/shared-service.js";
import { setup, ledger } from "./helpers/shared-flow.js";
import { fillRewards } from "./helpers/rewards.js";

async function capture(form, width, name) {
  await form.page().setViewportSize({ width: 1680, height: width === 326 ? 4200 : 2200 });
  await sizeComposePane(form, width);
  await form.screenshot({ path: test.info().outputPath(name + ".png") });
  expect(await form.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThan(2);
}

async function preview(form) {
  await form.getByRole("button", { name: "Review transaction" }).click();
  const review = form.page().locator(".invoices-review-page:visible");
  const content = review.locator("[data-shared-preview]");
  await expect(content).toBeVisible();
  await expect(content).not.toContainText("INVOICES.");
  await expect(content.locator("[data-share-slider]").first()).toBeEnabled();
  await expect(content.locator("[data-manager-view]")).toBeVisible();
  await expect(content.locator('[data-shared-action="finalize"]')).toHaveCount(0);
  return review;
}

async function mixedReview(form) {
  await form.getByRole("button", { name: "Review transaction" }).click();
  const review = form.page().locator(".invoices-review-page:visible");
  await expect(review.locator("[data-review-invoice]")).toContainText(/Price|Party pays/);
  await expect(review.locator("[data-review-invoice]")).toContainText(/Rewards|Party receives/);
  await expect(review.locator("[data-charge-ratio],[data-charge-status]")).toHaveCount(0);
  await expect(review.locator("[data-review-count]")).toContainText("Everyone");
  await expect(review.locator('[data-action="issue"]')).toBeEnabled();
  return review;
}

async function checkViewers(form) {
  const review = await preview(form);
  await expect(review.locator("[data-review-count]")).toContainText("Everyone");
  const own = review.locator("[data-share-owner]").first();
  const initial = await own.getAttribute("data-share-owner");
  await expect(own.locator("[data-share-amount]")).toHaveValue("10");
  await review.locator("[data-as-actor]").last().check();
  await expect(own).not.toHaveAttribute("data-share-owner", initial);
  await expect(own.locator("[data-share-amount]")).toHaveValue("10");
  await review.screenshot({ path: test.info().outputPath("preview.png") });
  await review.locator('[data-action="back"]').click();
  await expect(review).toBeHidden();
}

test("shared composer accepts both terms, separates violations and starts offers evenly", async ({
  world,
}) => {
  const { form } = await setup(world);
  await expect(
    form.locator("[data-share-weight],[data-approver],[data-shared-purpose]"),
  ).toHaveCount(0);
  await expect(form.locator("[data-service-pricing]")).toBeHidden();
  await expect(form.locator("[data-rewards]")).toBeVisible();
  await capture(form, 1414, "dinner");
  await checkRewardSpacing(form);
  await checkViewers(form);
  const price = await checkMissingTerms(form);
  await checkExchange(form, price);
  await checkSeparateDraft(form);
});

async function checkRewardSpacing(form) {
  const reward = form.locator("[data-rewards] [data-currency-label=gp]");
  const drop = form.locator("[data-reward-drop]");
  const baseline = (await form.locator("[data-item-drop]").boundingBox()).y;
  expect((await drop.boundingBox()).y).toBe(baseline);
  await reward.fill("6");
  await form.screenshot({ path: test.info().outputPath("currency-reward.png") });
  expect((await drop.boundingBox()).y).toBe(baseline);
  await reward.fill("");
  expect((await drop.boundingBox()).y).toBe(baseline);
}

async function checkMissingTerms(form) {
  const pair = form.locator("[data-recipient-pair]").last();
  await pair.uncheck();
  const price = form.locator("[data-catalog-prices] [data-currency-label=gp]");
  await price.fill("");
  await form.locator("[data-custom-preview]").click();
  const errors = form.locator("[data-custom-result]");
  await expect(errors).toContainText("two distinct Actors");
  await expect(errors).toContainText("at least one charge or reward");
  await pair.check();
  return price;
}

async function checkExchange(form, price) {
  await fillRewards(form, [["gp", 8]]);
  const treasure = await preview(form);
  await expect(treasure.locator("[data-shared-preview] .invoices-party-totals")).toContainText(
    "8 gp",
  );
  await treasure.locator('[data-action="back"]').click();
  await expect(treasure).toBeHidden();
  await price.fill("20");
  await expect(price).toHaveValue("20");
  const review = await mixedReview(form);
  await review.locator('[data-action="back"]').click();
  await expect(review).toBeHidden();
}

async function checkSeparateDraft(form) {
  await form.locator('[data-delivery="separate"]').click();
  await expect(form.locator("[data-approver]:visible")).toHaveCount(0);
  await expect(form.locator("[data-reward-drop]")).toHaveText(/RollTable/, { useInnerText: true });
  await expect(form.locator("[data-rewards] [data-currency-label=gp]")).toHaveValue("8");
  await expect(form.locator("[data-catalog-prices] [data-currency-label=gp]")).toHaveValue("20");
  const secret = form.locator(
    "[data-rewards] .invoices-currency-amount:has([data-currency-label=gp]) [data-secret-reward]",
  );
  const currencies = form.locator("[data-rewards] [data-currency-columns]");
  await expect(currencies).toHaveCSS("padding-bottom", "32px");
  await secret.check();
  await form.locator('[data-delivery="shared"]').click();
  await expect(currencies).toHaveCSS("padding-bottom", "32px");
  await form.locator("[data-custom-preview]").click();
  await expect(form.locator("[data-custom-result]")).toContainText(
    "Reveal or remove secret rewards",
  );
  await secret.uncheck();
  await expect(currencies).toHaveCSS("padding-bottom", "0px");
  await expect(form.locator("[data-custom-result]")).toBeHidden();
}

test("shared composer scales Service prices per Actor without multiplying rewards", async ({
  world,
}) => {
  const form = await createService(world.gm, true);
  const toggle = form.getByRole("checkbox", { name: "Price per Actor" });
  const amounts = form.locator(".invoices-quote-terms__line strong");
  await expect(toggle).not.toBeChecked();
  await expect(amounts).toHaveText(["5", "+1"]);
  await capture(form, 1414, "flat-price");
  await expectPricingPlacement(form, false);
  await toggle.press("Space");
  await expect(toggle).toBeFocused();
  await expect(amounts).toHaveText(["25", "+1"]);
  await expect(form.locator("[data-service-pricing] output")).toHaveText("5 Actors");
  await capture(form, 1414, "shop");
  await expectPricingPlacement(form, false);
  await capture(form, 326, "narrow");
  await expectPricingPlacement(form, true);
  await sizeComposePane(form, 1414);
  const review = await mixedReview(form);
  await expect(review.locator(".invoices-party-totals__term").first()).toContainText("25 gp");
  await expect(review.locator("[data-review-invoice]")).toContainText("+1");
  await expect(review.locator("[data-review-invoice]")).toContainText("Longsword");
  await review.screenshot({ path: test.info().outputPath("shop-review.png") });
  await review.locator('[data-action="back"]').click();
  await expect(review).toBeHidden();
  await checkPricingDraft(form);
  await changeCount(form, amounts);
  await reviewScheduledExchange(form);
});

async function reviewScheduledExchange(form) {
  await form.getByRole("radio", { name: "Schedule once" }).check();
  await form.locator("[data-clock]").fill("12:15");
  const scheduled = await mixedReview(form);
  await scheduled.locator('[data-action="back"]').click();
  expect(await ledger(form.page())).toHaveLength(0);
}

async function changeCount(form, amounts) {
  await form.locator("[data-recipient-pair]:checked").first().uncheck();
  await expect(form.locator("[data-service-pricing] output")).toHaveText("4 Actors");
  await expect(amounts).toHaveText(["20", "+1"]);
  await form.locator('[data-delivery="separate"]').click();
  await expect(amounts).toHaveText(["5", "+1"]);
  await expect(form.locator("[data-price-per-actor]")).toBeDisabled();
  await form.locator('[data-delivery="shared"]').click();
  await expect(amounts).toHaveText(["20", "+1"]);
  await form.locator("[data-price-per-actor]").uncheck();
  await expect(amounts).toHaveText(["5", "+1"]);
  await expect(form.locator("[data-catalog-prices] [data-currency-label=gp]")).toHaveValue("5");
}

test("shared composer sends the adjusted Service total once with one vote for five Actors", async ({
  world,
}) => {
  const { gm } = world;
  const form = await createService(gm, false);
  await sizeComposePane(form, 326);
  await form.locator("[data-adjustment=price] [data-percent]").fill("-20");
  await expect(form.locator(".invoices-quote-terms__line strong")).toHaveText("4");
  await expectPricingPlacement(form, true);
  await form.locator("[data-price-per-actor]").check();
  await expect(form.locator(".invoices-quote-terms__line strong")).toHaveText("20");
  await expectPricingPlacement(form, true);
  await capture(form, 1414, "service");
  const review = await preview(form);
  await expect(review.locator("[data-shared-preview] .invoices-party-totals")).toContainText(
    "20 gp",
  );
  await expect(review.locator("[data-share-owner]")).toHaveCount(5);
  await review.locator('[data-action="issue"]').click();
  await expect(review).toBeHidden();
  const [record] = await ledger(gm);
  expect(record.shared.snapshot.approvers).toHaveLength(1);
  expect(record.shared.shares.map((row) => row.amounts)).toEqual(Array(5).fill([400]));
});
