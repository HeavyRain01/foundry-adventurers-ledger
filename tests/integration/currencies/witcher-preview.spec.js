import { test, expect } from "../helpers/world.js";
import { openCurrencies } from "../helpers/manager.js";

test.skip(!process.env.E2E_FOUNDRY_WITCHER, "Set the pinned Witcher system fixture path.");

const openRates = (pane) => pane.locator('[data-currency="reporting"]').click();
const coin = (scope, label) => scope.locator('[data-preview-coin="' + label + '"]');

async function narrowPreview(pane, actors, info) {
  await pane.evaluate((node) => {
    node.style.inlineSize = "484px";
    node.style.flex = "none";
    node.style.height = "1850px";
    node.closest(".application").style.height = "2010px";
  });

  const preview = pane.locator("[data-preview-panel]");
  const labels = actors.first().locator(".invoices-currency-amount span");

  expect(
    await labels.evaluateAll((nodes) => Math.max(...nodes.map((node) => node.clientHeight))),
  ).toBeLessThan(25);
  await preview.screenshot({ path: info.outputPath("witcher-simulation.png") });
  expect(await preview.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThan(2);
}

async function simulate(pane, info) {
  const price = pane.locator("[data-preview-price]");

  await coin(price, "Crown").fill("0.5");
  await coin(price, "Floren").fill("1");
  await pane.locator("[name=simulate]").check();

  const actors = pane.locator("[data-preview-actor]");

  await expect(actors).toHaveCount(2);
  for (const actor of await actors.all()) await coin(actor, "Crown").fill("2.5");
  await expect(actors.first().locator("dd").nth(1)).toHaveText("2.5 Crown");
  await expect(actors.first().locator("dd").nth(2)).toHaveText("0.25 Floren");
  await expect(actors.last().locator("dd").nth(2)).toHaveText("0.25 Floren");

  const names = await actors.locator("strong").allTextContents();

  expect(new Set(names).size).toBe(2);
  expect(names.join(" ")).not.toMatch(/Actor \d/);
  await narrowPreview(pane, actors, info);
  await coin(price, "Floren").fill("0.3");
  await expect(pane.locator("[data-preview-error]")).toBeVisible();
  await coin(price, "Floren").fill("0.5");
  await expect(pane.locator("[data-preview-error]")).toBeHidden();
  await expect(actors.first().locator("dd").nth(1)).toHaveText("1 Crown");
  expect(await actors.locator("strong").allTextContents()).toEqual(names);
}

test("Witcher simulation funds mixed Florens and Crowns without changing actors", async ({
  world: { gm },
}, info) => {
  const pane = await openCurrencies(gm);

  await openRates(pane);
  await pane.locator("[name=conversions]").check();
  await pane.locator("[name=allowChange]").check();
  await simulate(pane, info);
  await pane.locator('button[type="submit"]').click();
  await openRates(pane);
  await expect(pane.locator("[name=simulate]")).not.toBeChecked();
  await expect(coin(pane.locator("[data-preview-price]"), "Floren")).toHaveValue("");
  expect(await gm.evaluate(() => game.actors.size)).toBe(0);
});

test("FalseCoin is an editable default and exclusions preserve custom rates", async ({
  world: { gm },
}) => {
  const pane = await openCurrencies(gm);

  await openRates(pane);

  const excluded = pane.getByRole("checkbox", { name: "FalseCoin", exact: true });
  const rate = pane.locator('[data-equation]:has-text("FalseCoin") [data-rate]');

  await expect(excluded).toBeChecked();
  await excluded.uncheck();
  await rate.fill("2");
  await pane.locator("[name=conversions]").check();

  const price = pane.locator("[data-preview-price]");

  await coin(price, "Crown").fill("1");
  await coin(price, "FalseCoin").fill("0.5");

  const first = pane.locator("[data-preview-actor]").first();

  await expect(first.locator("[data-preview-result]")).toHaveText("0.5 FalseCoin");
  await pane.locator("button[type=submit]").click();
  await openRates(pane);
  await expect(excluded).not.toBeChecked();
  await expect(rate).toHaveValue("2");
  await excluded.check();
  await pane.locator("button[type=submit]").click();
  await openRates(pane);
  await expect(excluded).toBeChecked();
  await expect(rate).toHaveValue("2");
  await coin(price, "Crown").fill("1");
  await coin(price, "FalseCoin").fill("0.5");
  await expect(first.locator("[data-preview-result]")).toHaveText("0.5 Crown 0.5 FalseCoin");
});
