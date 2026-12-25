import { test, expect } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { guidedPane, capture } from "./helpers/guided.js";
import { sizeComposePane } from "./helpers/compose-pane.js";
import { chooseRecipient } from "./helpers/recipients.js";

async function actor(gm, name, img) {
  const pair = await seedActor(gm);
  await gm.evaluate(
    ({ id, name, img }) =>
      game.actors
        .get(id)
        .update({ name, img })
        .then(() => true),
    { id: pair.actorId, name, img },
  );
  return pair;
}

async function checkSheet(summary, id) {
  const page = summary.page();
  const link = summary.getByRole("button", { name: "Mira", exact: true });
  await expect(link.locator("img")).toHaveAttribute("src", "icons/svg/wingfoot.svg");
  await link.press("Enter");
  await expect.poll(() => page.evaluate((k) => game.actors.get(k).sheet.rendered, id)).toBe(true);
  await page.evaluate(
    (k) =>
      game.actors
        .get(k)
        .sheet.close()
        .then(() => true),
    id,
  );
  await expect(link).toBeFocused();
}

async function checkOverview(host, width, view) {
  await sizeComposePane(host, width);
  const summary = host.locator("[data-draft-summary]");
  const termCount = view === "rewards" ? 1 : 2;
  await expect(summary).toContainText("5 Gold");
  await expect(summary.locator("[data-side=rewards]")).toHaveCount(termCount - 1);
  if (termCount === 2) await expect(summary).toContainText("2 Silver");
  const values = summary.locator(".invoices-history-entity > span:not(.invoices-history-entity)");
  await expect(values).toHaveCount(2 + termCount);
  const size = width === 2128 ? 22 : 16;
  await expect
    .poll(() =>
      values.evaluateAll((nodes) =>
        nodes.map((node) => parseFloat(getComputedStyle(node).fontSize)),
      ),
    )
    .toEqual(Array(2 + termCount).fill(size));
  const portraits = summary.locator(".invoices-draft-summary__recipients img");
  await expect(portraits).toHaveCount(2);
  for (const image of await portraits.all()) {
    await expect.poll(() => image.evaluate((node) => node.naturalWidth)).toBeGreaterThan(0);
    expect((await image.boundingBox()).width).toBeGreaterThanOrEqual(24);
  }
  await capture(host, view + "-" + width);
}

test("Guided overview shows Actor portraits and equally sized terms across pane widths", async ({
  world: { gm },
}) => {
  const mira = await actor(gm, "Mira", "icons/svg/wingfoot.svg");
  const aldren = await actor(gm, "Aldren", "icons/svg/book.svg");
  const host = await guidedPane(gm, 2128);
  const next = host.locator("[data-guide-next]");
  await host.locator("[name=title]").fill("Dinner at the Kingfisher");
  await host.locator("[data-purpose] [value=exchange]").check();
  await next.click();
  for (const { actorId, payerId } of [mira, aldren]) await chooseRecipient(host, actorId, payerId);
  const summary = host.locator("[data-draft-summary]");
  await checkSheet(summary, mira.actorId);
  await next.click();
  await host.locator("[data-catalog-prices] [data-currency-label=gp]").fill("5");
  await next.click();
  await host.locator("[data-rewards] [data-currency-label=sp]").fill("2");
  for (const width of [2128, 740, 356]) await checkOverview(host, width, "rewards");
  await host.locator("[data-step=recipients]").click();
  await checkOverview(host, 740, "recipients");
  await host.locator("[data-step=quote]").click();
  await checkOverview(host, 2128, "quote");
});
