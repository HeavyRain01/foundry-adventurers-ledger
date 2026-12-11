import { setCustomDescription } from "./helpers/quote-description.js";
import { boardExample } from "./helpers/review-fixture.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { expect, test } from "./helpers/world.js";
test("740 px review switches actor inventory and preserves the two delivery targets", async ({
  world,
}, info) => {
  const { gm } = world;
  await gm.setViewportSize({ width: 1440, height: 1400 });
  const { pairs } = await boardExample(gm);
  await gm.evaluate(
    ([mira]) => game.actors.get(mira).update({ "system.currency.gp": 150 }),
    pairs[0],
  );
  await gm.evaluate(([fen]) => game.actors.get(fen).update({ "system.currency.gp": 2 }), pairs[1]);
  const host = await draftReview(gm, pairs);
  await host.getByRole("button", { name: "Review transaction" }).click();
  const review = gm.getByRole("dialog", { name: "Review transaction" });
  await expect(review.locator("[data-charge-ratio]")).toHaveText("5/150");
  await expect(review.locator("[data-charge-status]")).toHaveText("Enough");
  await expect(review.locator("[data-contribution-picker]")).toHaveCount(0);
  await expect(review.locator(".invoices-invoice-response")).toHaveCount(0);
  expect(Math.round((await review.boundingBox()).width)).toBe(740);
  await expectCentered(review);
  await review.screenshot({ path: info.outputPath("mira-740.png") });
  await review.getByRole("radio", { name: /Fen/ }).check();
  await expect(review.locator("[data-charge-ratio]")).toHaveText("5/2");
  await expect(review.locator("[data-charge-status]")).toHaveText("Short 3");
  await expectCentered(review);
  await review.screenshot({ path: info.outputPath("fen-740.png") });
  await review.getByRole("button", { name: "Back to edit" }).click();
  await expect(host.locator("[data-recipient-total]")).toContainText("2 selected");
});

async function expectCentered(review) {
  const { x, y, width, height } = await review.boundingBox();
  const viewport = review.page().viewportSize();
  expect(Math.abs(x + width / 2 - viewport.width / 2)).toBeLessThan(2);
  expect(Math.abs(y + height / 2 - viewport.height / 2)).toBeLessThan(2);
}

async function draftReview(gm, pairs) {
  await gm.evaluate(() =>
    game.modules
      .get("adventurers-ledger")
      .api.openComposer()
      .then(() => undefined),
  );
  const host = gm.locator("[data-transaction]:visible");
  for (const [actor, user] of pairs.slice(0, 2)) await chooseRecipient(host, actor, user);
  await host.locator("[name=title]").fill("Trading post exchange");
  await setCustomDescription(host, "Trading post exchange");
  await host
    .locator('[data-catalog-prices] [data-currency-amount*="system.currency.gp"]')
    .fill("5");
  await host.locator('[data-rewards] [data-currency-amount*="system.currency.sp"]').fill("25");
  return host;
}
