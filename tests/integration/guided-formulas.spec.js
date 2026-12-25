import { test, expect } from "./helpers/world.js";
import { openInputs } from "./helpers/guided-courier.js";
import { capture } from "./helpers/guided.js";
import { sizeComposePane } from "./helpers/compose-pane.js";
import { setCustomDescription } from "./helpers/quote-description.js";

async function setAmount(host, value) {
  const count = host.getByLabel("parcels", { exact: true });
  await count.fill(value);
  await expect(
    host.locator("[data-formula-side=rewards] .invoices-formula-preview__result"),
  ).toHaveText("→ " + value);
  await expect(
    host.locator("[data-formula-side=description]").filter({ hasText: "{{parcels}}" }),
  ).toContainText("→ " + value);
  await expect(host.locator("[data-description-saved]")).toContainText(
    "Deliver " + value + " parcels",
  );
}

async function applyPrice(host) {
  await host.locator("[data-guide-next]").click();
  const currency = host.locator(
    "[data-catalog-prices] .invoices-currency-amount:has([data-currency-label=gp])",
  );
  const gold = currency.locator("[data-currency-amount]");
  const fx = currency.locator("[data-expression-trigger]");
  await expect(fx).not.toHaveAttribute("data-has-formula");
  await gold.fill("@parcels * 3");
  await gold.press("Tab");
  await expect(fx).toHaveAttribute("data-has-formula");
  await expect(host.locator("[data-formula-side=price]")).toContainText("5 * 3");
  await expect(host.locator("[data-formula-side=price]")).toContainText("→ 15");
  await capture(host, "active-price");
  await gold.fill("7");
  await gold.press("Tab");
  await expect(fx).not.toHaveAttribute("data-has-formula");
  await expect(host.locator("[data-formula-side=price]")).toHaveCount(0);
}

async function checkDescription(host) {
  const tokens = host.locator("[data-formula-side=description]");
  await expect(tokens).toHaveCount(3);
  await sizeComposePane(host, 740);
  await host.locator("[data-description-edit]").click();
  await expect(host.locator("[data-description-editing] [contenteditable=true]")).toBeVisible();
  await expect(tokens).toHaveCount(3);
  await capture(host, "edit-description");
  await host.locator("[data-description-cancel]").click();
  await expect(host.locator("[data-description-edit]")).toBeFocused();
  await setCustomDescription(host, "Contact {{contact}}.");
  await expect(tokens).toHaveCount(1);
  await expect(tokens).toContainText("Mira");
  await expect(host.locator("[data-description-saved]")).toContainText("Contact Mira.");
}

test("Formula traces follow draft edits and literal replacements", async ({ world: { gm } }) => {
  const host = await openInputs(gm);
  await host.getByLabel("contact", { exact: true }).fill("Mira");
  await host.getByRole("combobox", { name: "window", exact: true }).selectOption("Morning");
  await setAmount(host, "2");
  await setAmount(host, "5");
  await applyPrice(host);
  await host.locator("[data-guide-next]").click();
  await expect(host.locator("[data-rewards] [data-has-formula]")).toHaveCount(1);
  await capture(host, "active-reward");
  await host.locator("[data-guide-next]").click();
  await checkDescription(host);
  await host.locator("[data-guide-next]").click();
  await expect(host.locator("[data-formula-preview]")).toBeHidden();
  await host.locator("[data-schedule-mode] [value=once]").check();
  await capture(host, "schedule-once");
  await host.locator("[data-schedule-mode] [value=repeat]").check();
  await capture(host, "repeat");
});
