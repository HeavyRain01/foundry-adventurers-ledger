import { paneBack } from "./helpers/pane-back.js";
import { profileWindowResize } from "./helpers/history-resize.js";
import { capturePane } from "./helpers/history-pane.js";
import { history, seedActor } from "./helpers/invoice.js";
import { seedHistorySamples } from "./helpers/history-records.js";
import { expect, test } from "./helpers/world.js";

async function checkSide(card, panel, side, total) {
  const row = card.locator(`[data-side="${side}"]`);
  const entries = row.locator(".invoices-transaction-term-preview__entry:visible");
  const more = row.locator("[data-term-more]");

  await expect(more).toBeVisible();

  const count = await entries.count();

  expect(count).toBeGreaterThan(0);
  await expect(more).toHaveText(`+${total - count} more`);

  const strip = row.locator("invoices-term-strip");
  const metrics = await strip.evaluateHandle((node) => node.metrics);

  await more.focus();
  await more.press("Enter");
  await expect(panel.locator(`[data-history-term-target="${side}"]`)).toBeFocused();
  await expect(panel.locator(`[data-history-term-target="${side}"] + dd`)).toContainText(
    "Parcel 13",
  );
  await (await paneBack(panel)).click();
  await expect(more).toBeFocused();
  expect(await strip.evaluate((node, cached) => node.metrics === cached, metrics)).toBe(true);
  await metrics.dispose();

  return count;
}

async function checkContinuousResize(card) {
  const mutations = await card.evaluate(async (original) => {
    const panel = original.closest("[data-manager-panel]");
    const copies = Array.from({ length: 40 }, () => original.cloneNode(true));

    original.parentElement.append(...copies);

    const frame = () => new Promise(requestAnimationFrame);

    await frame();
    await frame();

    let writes = 0;
    const observer = new MutationObserver((records) => {
      writes += records.length;
    });

    for (const strip of copies.flatMap((copy) => [...copy.querySelectorAll("invoices-term-strip")]))
      observer.observe(strip, { attributes: true, childList: true, subtree: true });
    for (let step = 0; step < 20; step++) {
      panel.style.width = panel.style.minWidth = 828 - (step % 2) * 460 + "px";
      await frame();
    }
    await frame();
    observer.disconnect();
    for (const copy of copies) copy.remove();

    return writes;
  });

  expect(mutations).toBe(0);
  await expect(
    card.locator('[data-side="price"] .invoices-transaction-term-preview__entry'),
  ).toHaveCount(1);
}

test("History fits linked terms by card width and restores the overflow control", async ({
  world,
}, info) => {
  const { gm } = world;

  await world.open("Payer");

  const seed = await seedActor(gm, { shared: true });

  await gm.waitForFunction(
    (id) =>
      Object.keys(game.users.get(id).getFlag("adventurers-ledger", "publicKeys") ?? {}).length,
    seed.payerId,
  );
  await seedHistorySamples(gm, seed, { manyTerms: true });

  const panel = await history(gm);
  const card = panel.locator("article").filter({
    has: panel.page().locator("[data-history-open]", { hasText: "Guild courier delivery" }),
  });

  await profileWindowResize(card, info);
  await capturePane(panel, 828, info, "adaptive-terms-828");
  await checkContinuousResize(card);
  await checkSide(card, panel, "price", 15);
  await checkSide(card, panel, "rewards", 14);
  await capturePane(panel, 360, info, "adaptive-terms-360");

  const narrow = await checkSide(card, panel, "price", 15);

  await capturePane(panel, 690, info, "adaptive-terms-690");

  const prices = card.locator('[data-side="price"] .invoices-transaction-term-preview__entry');

  await expect.poll(() => prices.count()).toBeGreaterThan(narrow);
  expect(await checkSide(card, panel, "price", 15)).toBeGreaterThan(narrow);
});
