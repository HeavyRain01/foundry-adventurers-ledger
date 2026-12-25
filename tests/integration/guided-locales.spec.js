import { test, expect } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { sizeComposePane } from "./helpers/compose-pane.js";
import { capture } from "./helpers/guided.js";
import { readInvoices } from "./helpers/issuance.js";

async function openComposer(gm, language) {
  await gm.reload({ waitUntil: "domcontentloaded" });
  await gm.waitForFunction(
    (lang) => globalThis.game?.ready && game.i18n.lang === lang && canvas.ready,
    language,
  );
  await gm.evaluate(() =>
    game.modules
      .get("adventurers-ledger")
      .api.openComposer()
      .then(() => true),
  );
  return gm.locator('[data-manager-panel="compose"]:visible [data-transaction]').first();
}

async function checkWords(labels, count) {
  await expect(labels).toHaveCount(count);
  const split = await labels.evaluateAll((elements) => {
    const range = document.createRange();
    const broken = [];
    for (const element of elements) {
      const node = element.firstChild;
      for (const match of node.textContent.matchAll(/\S+/gu)) {
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        if (range.getClientRects().length > 1) broken.push(match[0]);
      }
    }
    return broken;
  });
  expect(split).toEqual([]);
}

async function checkNarrowBill(host, language, { actorId, payerId }) {
  await sizeComposePane(host, 356);
  const next = host.locator("[data-guide-next]");
  await host.locator("[name=title]").fill("Dinner at the Kingfisher");
  await next.click();
  await chooseRecipient(host, actorId, payerId);
  await next.click();
  const amount = host.locator("[data-catalog-prices] [data-currency-label=gp]");
  await amount.fill("12");
  await capture(host, language + "-price");
  await checkWords(next.locator("span:visible"), 1);
  await next.click();
  await next.click();
  await next.click();
  await expect(host.locator(".invoices-review-page [data-action=issue]")).toBeVisible();
  await host.locator("[data-compose-view=full]").check();
  await expect(amount).toHaveValue("12");
  await capture(host, language + "-full-356");
  await checkWords(host.locator("[data-compose-view] + span:visible"), 2);
  await checkWords(host.locator("[data-transaction-source] span:visible"), 2);
}

for (const language of ["ru", "uk"]) {
  test(
    "Narrow labels keep whole words and Full form survives reload in " + language,
    async ({ world: { gm } }) => {
      test.setTimeout(110000);
      const recipient = await seedActor(gm);
      await gm.evaluate((lang) => game.settings.set("core", "language", lang), language);
      await gm.setViewportSize({ width: 1440, height: 2600 });
      const host = await openComposer(gm, language);
      await checkNarrowBill(host, language, recipient);
      await sizeComposePane(host, 740);
      await host.locator("[data-custom-preview]").click();
      const review = host.locator(".invoices-review-page");
      await expect(review.locator("[data-player-alert]")).toBeVisible();
      await review.locator("[data-action=issue]").click();
      await expect.poll(async () => (await readInvoices(gm)).length).toBe(1);
      expect((await readInvoices(gm))[0].snapshot.lines[0].amount).toBe(12);
      const reopened = await openComposer(gm, language);
      await expect(reopened.locator("[data-compose-view=full]")).toBeChecked();
      await expect(reopened.locator("[data-catalog-prices] [data-currency-label=gp]")).toHaveValue(
        "",
      );
    },
  );
}
