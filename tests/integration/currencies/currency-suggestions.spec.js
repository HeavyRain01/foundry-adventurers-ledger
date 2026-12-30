import { seedActor } from "../helpers/invoice.js";
import { catalogRecord } from "../helpers/service-list.js";
import { openComposePane, sizeComposePane } from "../helpers/compose-pane.js";
import { selectEntry } from "../helpers/catalog-choice.js";
import { test, expect } from "../helpers/world.js";
import { addParameter, openCatalog } from "../helpers/catalog.js";
import { matchPaneWidth } from "../helpers/place-detail.js";

test("Price and Rewards suggest only supported draft inputs", async ({ world }, info) => {
  const ledger = await openCatalog(world.gm);

  await ledger.getByRole("button", { name: "New Service", exact: true }).click();

  const form = ledger.getByRole("form", { name: "New Service" });

  await addParameter(form, "parcels", "number");
  await addParameter(form, "note", "text");
  await addParameter(form, "roll", "inlineRoll");
  await matchPaneWidth(ledger.locator("[data-manager-panel=catalog]:visible"), world.gm, 326);

  const gold = form.locator('[data-catalog-prices] [data-currency-label="gp"]');
  const menu = form.locator("[data-input-suggestions]:popover-open");

  await gold.pressSequentially("@");
  await expect(menu.locator("[data-option-name]")).toHaveText(["parcels", "roll"]);
  await gold.pressSequentially("z");
  await expect(menu.getByText("No matching inputs")).toBeVisible();
  await menu.screenshot({ path: info.outputPath("empty.png") });
  await gold.press("Escape");
  await expect(menu).toHaveCount(0);
  await gold.fill("@ro");
  await menu.getByRole("option").click();
  await expect(gold).toHaveValue("@roll");
  await verifyReward(form, menu, info);
});

async function verifyReward(form, menu, info) {
  const silver = form.locator('[data-rewards] [data-currency-label="sp"]');

  await silver.pressSequentially("@");
  await expect(menu.locator("[data-option-name]")).toHaveText(["parcels", "roll"]);
  await silver.pressSequentially("pa");
  await silver.press("ArrowDown");
  await expect(menu.getByRole("option", { selected: true })).toContainText("parcels");
  await menu.screenshot({ path: info.outputPath("keyboard.png") });
  await silver.press("Enter");
  await expect(silver).toHaveValue("@parcels");
  await expect(silver).toBeFocused();
  await expect(menu).toHaveCount(0);
}

test("Composer links a suggested reward and preserves a manual price", async ({ world }, info) => {
  await seedActor(world.gm);
  await seedCourier(world.gm);

  const form = await openComposePane(world.gm);

  await form.getByRole("radio", { name: "Service quote", exact: true }).check();
  await selectEntry(form, "Service", /^Courier/);
  await sizeComposePane(form, 326);

  const count = form.getByLabel("parcel", { exact: true });
  const gold = form.locator('[data-catalog-prices] [data-currency-label="gp"]');
  const silver = form.locator('[data-rewards] [data-currency-label="sp"]');

  await count.fill("3");
  await expect(gold).toHaveValue("3");
  await silver.fill("@pa");
  await silver.press("ArrowDown");
  await silver.press("Enter");
  await expect(silver).toHaveValue("3");
  await capture(form, info, "three");
  await count.fill("4");
  await expect(gold).toHaveValue("4");
  await expect(silver).toHaveValue("4");
  await capture(form, info, "four");
  await gold.fill("8");
  await count.fill("5");
  await expect(gold).toHaveValue("8");
  await expect(silver).toHaveValue("5");
  await form.getByRole("button", { name: "Restore original price" }).click();
  await expect(gold).toHaveValue("5");
});

async function seedCourier(gm) {
  await catalogRecord(gm, {
    kind: "service",
    name: "Courier",
    parameters: [{ name: "parcel", type: "number" }],
    terms: {
      source: { type: "text", text: "Delivery" },
      price: [{ tender: '["actor","system.currency.gp",null,null]', parameter: "parcel" }],
    },
  });
}

async function capture(form, info, label) {
  await form
    .locator(".invoices-transaction-terms")
    .screenshot({ path: info.outputPath(label + ".png") });
}
