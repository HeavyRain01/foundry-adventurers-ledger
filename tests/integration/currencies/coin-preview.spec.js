import { narrowInvoice } from "../helpers/pane-width.js";
import { test, expect } from "../helpers/world.js";
import { openCurrencies } from "../helpers/manager.js";
import { compose, seedActor } from "../helpers/invoice.js";

async function actors(gm) {
  await seedActor(gm);
  await gm.evaluate(async () => {
    await foundry.documents.Actor.create({
      name: "Elin",
      type: "character",
      img: "icons/svg/angel.svg",
    });
  });
}

test("Preview splits silver independently of Gold and adapts to a wide pane", async ({
  world: { gm },
}, info) => {
  await actors(gm);

  const pane = await openCurrencies(gm);
  const check = pane.locator("[data-show-currency]").first();

  expect((await check.boundingBox()).height).toBeLessThan(24);
  await pane.locator('[data-currency="reporting"]').click();
  await pane.evaluate((node) => {
    node.style.inlineSize = "1024px";
    node.style.flex = "none";
  });

  const preview = pane.locator("[data-split-preview]");
  const base = pane.locator("[name=reference]");
  const reference = await base.inputValue();

  await pane.locator('[data-preview-price] [data-preview-coin="Gold"]').clear();
  await pane.locator('[data-preview-price] [data-preview-coin="Silver"]').fill("5");
  await expect(preview).toContainText("2 Silver");
  await expect(preview).toContainText("5 Copper");
  await expect(preview.locator(".invoices-conversion-preview__portrait")).toHaveCount(2);
  await expect(preview).toContainText("Cora");
  await expect(preview).toContainText("Elin");
  await expect(base).toHaveValue(reference);
  expect((await preview.boundingBox()).x).toBeGreaterThan((await base.boundingBox()).x);
  expect((await pane.locator("[name=conversions]").boundingBox()).height).toBeLessThan(24);
  await checkWalletPreview(pane, info);
});

test("Compose applies currencies and conversions in one popup", async ({ world: { gm } }, info) => {
  const seed = await seedActor(gm);
  const form = await compose(gm, { ...seed, description: "Ferry crossing", amount: 2 });

  await form.locator("[data-catalog-prices] [data-currency-label=sp]").fill("5");
  await captureComposer(gm, info);

  const button = gm.locator("[data-quote-policy]");

  await expect(gm.locator(".invoices-quote-conversion button")).toHaveCount(1);
  await expect(button).toHaveText("3 currencies · Default on");

  const dialog = gm.locator("dialog.invoices-quote-conversion-menu");
  const electrum = dialog.getByRole("checkbox", { name: "Electrum" });
  const exact = dialog.locator("[data-allow-change]");
  const extra = form.locator("[data-catalog-prices] [data-currency-label=ep]");

  await checkCancel(button, dialog, electrum, exact, info);
  await expect(extra).toBeHidden();
  await button.click();
  await expect(electrum).not.toBeChecked();
  await expect(exact).toBeChecked();
  await electrum.check();
  await exact.uncheck();
  await dialog.locator("[data-apply]").click();
  await expect(button).toBeFocused();
  await expect(button).toHaveText("4 currencies · Exact only");
  await expect(extra).toBeVisible();
  await expect(form.locator("[data-rewards] [data-currency-label=ep]")).toBeVisible();
  await extra.fill("1");
  await button.click();
  await expect(electrum).toBeDisabled();
  await expect(exact).not.toBeChecked();
  await dialog.locator("[data-cancel]").click();
});

async function checkCancel(button, dialog, electrum, change, info) {
  await button.press("Enter");
  await expect(dialog).toHaveAccessibleName("Currencies & conversions");

  const cancel = dialog.locator("[data-cancel]");
  const apply = dialog.locator("[data-apply]");

  expect((await cancel.boundingBox()).y).toBeCloseTo((await apply.boundingBox()).y, 0);
  await dialog.screenshot({ path: info.outputPath("combined-popup.png") });
  await electrum.check();
  await change.uncheck();
  await change.press("Escape");
  await expect(button).toBeFocused();
  await button.click();
  await expect(electrum).not.toBeChecked();
  await expect(change).toBeChecked();
  await electrum.check();
  await dialog.locator("input[value=off]").check();
  await expect(change).toBeDisabled();
  await cancel.click();
  await expect(button).toBeFocused();
}

async function captureComposer(gm, info) {
  const transaction = gm.locator("[data-transaction]:visible");

  await narrowInvoice(transaction, 1414);

  const pane = gm.locator('[data-manager-panel="compose"]');

  expect(Math.round((await pane.boundingBox()).width)).toBe(1414);
  await transaction.screenshot({ path: info.outputPath("combined-compose.png") });
}

async function checkWalletPreview(pane, info) {
  const panel = pane.locator("[data-preview-panel]");

  await panel.locator("[name=simulate]").check();

  const first = panel.locator("[data-preview-actor]").first();
  const last = panel.locator("[data-preview-actor]").last();

  await first.locator("[data-preview-coin=Gold]").fill("1");
  await last.locator("[data-preview-coin=Silver]").fill("2");
  await last.locator("[data-preview-coin=Copper]").fill("5");
  await expect(first.locator("dd").nth(2)).toHaveText("7 Silver 5 Copper");
  await expect(last.locator("dd").nth(1)).toHaveText("2 Silver 5 Copper");
  await expect(panel.locator("[data-unpaid]")).toBeHidden();
  for (const box of await pane.locator("[data-exclude], [name=simulate]").all())
    expect((await box.boundingBox()).height).toBeLessThan(24);
  await pane.screenshot({ path: info.outputPath("wide.png") });
  await pane.locator("[name=allowChange]").uncheck();
  await expect(first.locator("[data-payment-error]")).toContainText("Exact coins needed");
  await pane.locator("[name=allowChange]").check();
  await panel.locator("[data-preview-price] [data-preview-coin=Gold]").fill("1");
  await expect(panel.locator("[data-unpaid]")).toHaveText(/2 Silver 5 Copper/);
  await panel.locator("[name=previewCount]").fill("4");
  await expect(panel.locator("[data-preview-actor]")).toHaveCount(4);
  await expect(first.locator("[data-preview-coin=Gold]")).toHaveValue("1");
  await expect(panel.locator("[data-preview-actor]").last().locator("img").first()).toHaveAttribute(
    "src",
    /^icons\/svg\//,
  );
  await verifyNarrowDraft(pane, info);
}

async function verifyNarrowDraft(pane, info) {
  const panel = pane.locator("[data-preview-panel]");

  await pane.evaluate((node) => {
    node.style.inlineSize = "484px";
    node.style.height = "1850px";
    node.closest(".application").style.height = "2010px";
  });
  await panel.locator("[name=previewCount]").fill("2");

  const price = panel.locator("[data-preview-price]");

  await price.locator("[data-preview-coin=Gold]").fill("5");
  await price.locator("[data-preview-coin=Silver]").fill("2");

  const actors = panel.locator("[data-preview-actor]");

  await expect(actors).toHaveCount(2);
  await actors.first().locator("[data-preview-coin=Gold]").fill("3");
  await actors.last().locator("[data-preview-coin=Gold]").fill("2");
  await actors.last().locator("[data-preview-coin=Silver]").fill("6");
  await actors.last().locator("[data-preview-coin=Copper]").clear();
  await expect(actors.first().locator("dd").nth(2)).toHaveText("4 Silver");
  await expect(actors.last().locator("dd").nth(1)).toHaveText("2 Gold 6 Silver");

  const positions = await actors
    .first()
    .locator("[data-preview-coin]")
    .evaluateAll((inputs) => inputs.map((input) => input.offsetTop));

  expect(new Set(positions).size).toBe(1);
  await panel.screenshot({ path: info.outputPath("mixed-price.png") });
  await pane.locator("[name=reference]").selectOption({ label: "Silver" });
  await expect(actors.first().locator("[data-preview-coin=Gold]")).toHaveValue("3");
  await expect(actors.first().locator("dd").nth(2)).toHaveText("4 Silver");
}
