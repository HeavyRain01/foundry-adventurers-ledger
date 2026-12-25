import { test, expect } from "./helpers/world.js";
import { openInputs } from "./helpers/guided-courier.js";
import { capture } from "./helpers/guided.js";
import { sizeComposePane } from "./helpers/compose-pane.js";
import { changeNote, seedDeliveryTable } from "./helpers/delivery-table.js";
import { dropCatalogDocument } from "./helpers/catalog.js";

async function fillInputs(host) {
  await host.getByLabel("contact", { exact: true }).fill("Mira");
  await host.getByRole("combobox", { name: "window", exact: true }).selectOption("Morning");
  const count = host.getByLabel("parcels", { exact: true });
  await expect(host.locator("[data-guide-next]")).toBeDisabled();
  await expect(host.locator("[data-quote-description]")).toBeHidden();
  await count.fill("2");
  return count;
}

async function checkLayout(host, width) {
  await sizeComposePane(host, width);
  const grid = host.locator(".invoices-quote-inputs:enabled .invoices-quote-inputs__grid");
  const inputs = grid.locator("input,select");
  const boxes = await inputs.evaluateAll((fields) =>
    fields.map((field) => field.getBoundingClientRect().toJSON()),
  );
  expect(boxes).toHaveLength(3);
  const [first, middle, last] = boxes;
  if (width === 356) {
    expect(middle.y).toBeGreaterThan(first.bottom);
    expect(last.y).toBeGreaterThan(middle.bottom);
  } else {
    expect(last.y).toBeCloseTo(first.y, 0);
    expect(last.x).toBeGreaterThan(middle.right);
  }
  expect(first.height).toBeGreaterThanOrEqual(width > 1000 ? 60 : 46);
  const pane = await host.boundingBox();
  expect((first.left + last.right) / 2).toBeCloseTo(pane.x + pane.width / 2, -1);
  const summary = await host.locator("[data-draft-summary]").boundingBox();
  expect(summary.y).toBeGreaterThan(last.bottom);
  await capture(host, "fields-" + width);
}

test("Guided centers distinct input types above live results without changing Full form", async ({
  world: { gm },
}) => {
  const host = await openInputs(gm);
  const count = await fillInputs(host);
  await expect(host.locator(".invoices-guided-input__type:visible")).toContainText([
    "Number",
    "Text",
    "Choice",
  ]);
  const preview = host.locator("[data-description-saved]");
  await expect(preview).toContainText("Deliver 2 parcels to Mira. Morning.");
  await expect(host.locator("[data-adjustment-summary]")).toContainText("Silver");
  for (const width of [2128, 740, 356]) await checkLayout(host, width);
  await sizeComposePane(host, 740);
  await count.clear();
  await count.press("Tab");
  await expect(host.locator("[data-adjustment-summary]")).toBeHidden();
  await expect(preview).toBeHidden();
  await capture(host, "missing");
  await count.fill("5");
  await expect(preview).toContainText("Deliver 5 parcels");
  await checkFullHeadings(host, count);
  await expect(preview).toContainText("Deliver 5 parcels");
});

async function checkFullHeadings(host, count) {
  await host.locator("[data-compose-view=full]").check();
  await expect(host.locator(".invoices-guided-input__type:visible")).toHaveCount(0);
  await expect(count).toHaveValue("5");
  await expect(host.locator("[data-term-heading]")).toHaveText(["Base price", "Base rewards"]);
  await expect(host.locator(".invoices-term-adjustment__header strong")).toHaveText([
    "Price adjustment",
    "Reward adjustment",
  ]);
  await expect(host.locator(".invoices-quote-terms__total:visible")).toHaveText([
    "Total price",
    "Total rewards",
  ]);
  await capture(host, "full-service");
  await host.locator("[data-compose-view=guided]").check();
  await expect(host.locator(".invoices-quote-terms__total:visible")).toHaveCount(0);
}

async function chooseReceipt(host, uuid) {
  await expect(host.locator("[data-item-choose]")).toBeHidden();
  await dropCatalogDocument(host.locator("[data-item-target]"), uuid);
  const page = host.page();
  const link = host.locator("[data-item-slot]").getByRole("button", { name: "Sealed receipt" });
  await expect(link.locator("img")).toBeVisible();
  await link.press("Enter");
  const id = uuid.split(".").pop();
  await expect.poll(() => page.evaluate((k) => game.items.get(k).sheet.rendered, id)).toBe(true);
  await page.evaluate(async (k) => {
    await game.items.get(k).sheet.close();
  }, id);
  await expect(link).toBeFocused();
}

async function checkUses(host) {
  const uses = (name) => host.locator(`[data-input-destinations="${name}"] [data-use]:visible`);
  await expect(uses("parcels")).toHaveText(["Price", "Rewards", "Description"]);
  await expect(uses("bonus")).toHaveText(["Price"]);
  await expect(uses("receipt")).toHaveText(["Rewards", "Description"]);
  await expect(uses("route")).toHaveText(["Description"]);
  const formula = host.locator("[data-inline-roll]");
  await expect(formula).toContainText("1d4");
  await expect(formula).toContainText("At delivery");
  await expect(formula.locator("input,button")).toHaveCount(0);
  const price = host.locator("[data-formula-side=price]");
  await expect(price).toContainText("@parcels + @bonus");
  await expect(formula).toContainText("Average 2.5");
  await expect(host.locator("[data-draft-summary] [data-side]")).toHaveCount(0);
  await expect(price).toBeHidden();
  await host.locator("[data-formula-preview] summary").press("Enter");
  await expect(price).toBeVisible();
  await expect(price).toContainText("2 + 2.5");
  await expect(price).toContainText("≈5");
  const item = await host.locator("[data-item-slot]").boundingBox();
  const table = await host.locator("[data-quote-table]").boundingBox();
  expect(item.y).toBeCloseTo(table.y, 0);
  await expect(host.locator("[data-adjustment-summary] [data-input-source]")).toHaveText(
    "Sealed receipt",
  );
  await capture(host, "all-inputs");
}

async function verifyDraw(host, roll) {
  const summary = host.locator("[data-input-summary]");
  for (const step of ["price", "rewards", "presentation", "delivery"]) {
    await host.locator("[data-guide-next]").click();
    await expect(host).toHaveAttribute("data-guided-step", step);
    await expect(summary).toContainText("Use the stairs");
    await expect(summary).toContainText("Sealed receipt");
    await expect(summary).toContainText("Average 2.5");
    const location = step === "price" ? "[data-adjustment=price]" : "[data-draft-summary]";
    await expect(host.locator(location)).toContainText("≈5 Gold");
    if (step === "price") {
      await expect(summary.locator("[data-used-here]")).toHaveCount(2);
      await expect(host.locator("[data-catalog-prices] [data-has-formula]")).toHaveCount(1);
    }
    if (step === "rewards") {
      const item = host.locator("[data-rewards] [data-item-input] [data-term-document]");
      await expect(item).toBeEnabled();
      await expect(item.locator("img")).toBeVisible();
      await expect(item).toHaveText("Sealed receipt");
    }
    if (step === "presentation") await expect(roll).toHaveText("Use the stairs");
    await capture(host, "summary-" + step);
  }
  await host.locator("[data-step=inputs]:visible").click();
  await host.locator("[data-compose-view=full]").check();
  await expect(host.locator("[data-item-link]")).toBeHidden();
  await expect(host.locator("[data-item-target]")).toHaveText("Sealed receipt");
  await host.locator("[data-compose-view=guided]").check();
  await expect(roll).toHaveText("Use the stairs");
}

async function checkSourceLayout(host, gm, tableId, roll) {
  await sizeComposePane(host, 740);
  const item = await host.locator("[data-item-slot]").boundingBox();
  expect((await host.locator("[data-quote-table]").boundingBox()).y).toBeCloseTo(item.y, 0);
  await capture(host, "item-740");
  await changeNote(gm, tableId, "Use the stairs");
  await host.locator("[data-table-draw]:visible").press("Enter");
  await expect(roll).toHaveText("Use the stairs");
  await sizeComposePane(host, 356);
  await gm.setViewportSize({ width: 1440, height: 3100 });
  await host.evaluate((node) =>
    foundry.applications.instances
      .get(node.closest(".application").id)
      .setPosition({ height: 3000 }),
  );
  await capture(host, "item-356");
  await host.evaluate((node) =>
    foundry.applications.instances
      .get(node.closest(".application").id)
      .setPosition({ height: 2050 }),
  );
  await sizeComposePane(host, 740);
}

test("Guided keeps Item selection and Service draws on the same draft", async ({
  world: { gm },
}) => {
  const tableId = await seedDeliveryTable(gm);
  const uuid = await gm.evaluate(
    async () =>
      (await foundry.documents.Item.create({ name: "Sealed receipt", type: "loot" })).uuid,
  );
  const host = await openInputs(gm, tableId);
  await fillInputs(host);
  const roll = host.locator("[data-table-result]:visible");
  await expect(roll).toHaveText("Use the gate");
  await capture(host, "awaiting-item");
  await chooseReceipt(host, uuid);
  await expect(host.locator("[data-description-saved]")).toContainText("Sealed receipt");
  await checkUses(host);
  await checkSourceLayout(host, gm, tableId, roll);
  await verifyDraw(host, roll);
  await host.locator("[data-item-clear]").click();
  await expect(host.locator("[data-item-target]")).toBeFocused();
  await expect(host.locator("[data-guide-next]")).toBeDisabled();
  await expect(host.locator("[data-quote-description]")).toBeHidden();
  await expect(roll).toHaveText("Use the stairs");
});
