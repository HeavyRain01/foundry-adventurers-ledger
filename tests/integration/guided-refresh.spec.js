import { test, expect } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { guidedPane, capture } from "./helpers/guided.js";
import { dropCatalogDocument } from "./helpers/catalog.js";

async function start(gm, purpose) {
  const { actorId, payerId } = await seedActor(gm);
  const host = await guidedPane(gm, 740);
  await host.locator("[name=title]").fill("Dinner at the Kingfisher");
  await host.locator(`[data-purpose] [value=${purpose}]`).check();
  await host.locator("[data-guide-next]").click();
  await chooseRecipient(host, actorId, payerId);
  await host.locator("[data-guide-next]").click();
  return host;
}

async function refresh(host) {
  const gm = host.page();
  const original = await host.locator("form").elementHandle();
  await gm.locator("[data-pane-controls]:visible [data-pane-refresh]:visible").first().click();
  await gm.waitForFunction((node) => !node.isConnected, original);
}

test("Pane refresh retains a pending Exchange and its reached steps", async ({ world: { gm } }) => {
  const host = await start(gm, "exchange");
  const price = host.locator("[data-catalog-prices] [data-currency-label=gp]");
  await price.fill("12");
  await host.locator("[data-guide-next]").click();
  await refresh(host);
  await expect(host).toHaveAttribute("data-guided-step", "rewards");
  await expect(host.locator("[data-purpose] [value=exchange]")).toBeChecked();
  await expect(price).toHaveValue("12");
  await expect(host.locator("[data-guide-next]")).toBeDisabled();
  await expect(host.locator("[data-guide-review]")).toBeHidden();
  await capture(host, "refreshed-exchange");
  await host.locator("[data-rewards] [data-currency-label=sp]").fill("3");
  await host.locator("[data-guide-review]").click();
  await expect(host.locator(".invoices-review-page")).toBeVisible();
  await host.locator("[data-step=recipients]").click();
  await refresh(host);
  await expect(host).toHaveAttribute("data-guided-step", "recipients");
  await host.locator("[data-step=review]").click();
  await expect(host.locator(".invoices-review-page")).toBeVisible();
});

async function fillSide(gm, editor) {
  const uuid = await gm.evaluate(
    async () =>
      (
        await foundry.documents.Item.create({
          name: "Token",
          type: "loot",
          system: { quantity: 1 },
        })
      ).uuid,
  );
  const drop = editor.locator("[data-term-drop]");
  const rows = editor.locator(":is([data-catalog-price-lines],[data-reward-lines]) > div");
  for (let i = 1; i <= 24; i++) {
    await dropCatalogDocument(drop, uuid);
    await expect(rows).toHaveCount(i);
  }
  await expect(drop).toHaveAttribute("aria-disabled", "true");
  return { drop, rows, uuid };
}

for (const price of [true, false]) {
  const side = price ? "Price" : "Rewards";
  test(`${side} is editable in both views after removing a full side`, async ({
    world: { gm },
  }) => {
    const host = await start(gm, price ? "charge" : "reward");
    const editor = host.locator(price ? "[data-catalog-prices]" : "[data-rewards]");
    const { drop, rows, uuid } = await fillSide(gm, editor);
    const target = price ? "reward" : "charge";
    await host.locator(`[data-purpose] [value=${target}]`).click();
    await host.locator("[data-remove-side]").click();
    await host.locator("[data-currency-amount]:visible").first().fill("2");
    await host.locator("[data-purpose] [value=exchange]").check();
    await expect(rows).toHaveCount(0);
    for (const mode of ["guided", "full"]) {
      await host.locator(`[data-compose-view=${mode}]`).check();
      const field = editor.locator("[data-currency-amount]:visible").first();
      await expect(field).toBeEnabled();
      await expect(drop).toHaveAttribute("aria-disabled", "false");
      await capture(host, side + "-" + mode);
    }
    await dropCatalogDocument(drop, uuid);
    await expect(rows).toHaveCount(1);
  });
}
