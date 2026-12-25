import { test, expect } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { chooseCategory } from "./helpers/guided-categories.js";
import { guidedPane, capture } from "./helpers/guided.js";
import { sizeComposePane } from "./helpers/compose-pane.js";
import { catalogRecord } from "./helpers/service-list.js";
import { selectEntry } from "./helpers/catalog-choice.js";

async function setUp(gm) {
  await seedActor(gm);
  for (const name of ["General", "Meals", "Guild fees", "Lodging", "Transport", "Supplies"]) {
    await catalogRecord(gm, {
      kind: "category",
      name,
      color: "#82aae4",
      image: "icons/svg/coins.svg",
    });
  }
  return guidedPane(gm, 2128);
}

async function checkSize(host, width) {
  await sizeComposePane(host, width);
  const choices = host.locator(".invoices-guided-purpose-option");
  const source = await host.locator("[data-transaction-source]").boundingBox();
  const title = await host.locator("[name=title]").boundingBox();
  const first = await choices.first().boundingBox();
  const last = await choices.last().boundingBox();
  const prompt = await host.locator("[data-compose-prompt] h2").boundingBox();
  expect(prompt.height).toBeGreaterThan(24);
  expect(prompt.y + prompt.height).toBeLessThan(source.y);
  expect(source.width).toBeCloseTo(title.width, 0);
  expect(first.x).toBeCloseTo(source.x, 0);
  expect(last.x + last.width).toBeCloseTo(source.x + source.width, 0);
  if (width === 356) expect(last.y).toBeGreaterThan(first.y + first.height);
  else expect(last.y).toBeCloseTo(first.y, 0);
  if (width === 2128) {
    expect(first.width).toBeGreaterThan(500);
    expect(first.height).toBeGreaterThanOrEqual(170);
    expect(title.height).toBeGreaterThanOrEqual(70);
    expect(source.x + source.width / 2).toBeCloseTo(
      (await host.boundingBox()).x + (await host.boundingBox()).width / 2,
      0,
    );
  }
  await checkCategories(host);
}

async function checkCategories(host) {
  const categories = host.locator("[data-inline-categories]");
  await expect(categories.locator("button:visible")).toHaveCount(4);
  const label = categories.locator(".invoices-category-label:visible").first();
  expect(
    await label.evaluate((node) => parseFloat(getComputedStyle(node).fontSize)),
  ).toBeGreaterThanOrEqual(16);
}

async function changePurpose(host) {
  await host.getByRole("radio", { name: "Charge", exact: true }).press("ArrowRight");
  await expect(host.locator("[data-step]:visible")).toHaveCount(6);
  await expect(host.locator("[data-step=rewards]")).toBeVisible();
  await capture(host, "reward");
  await host.getByRole("radio", { name: "Reward", exact: true }).press("ArrowRight");
  await expect(host.locator("[data-step]:visible")).toHaveCount(7);
  await capture(host, "exchange");
}

async function nameQuote(host) {
  await capture(host, "empty");
  await expect(host.locator("[data-guide-next]")).toBeDisabled();
  await expect(host.locator("[data-draft-summary]")).toBeHidden();
  await expect(host.locator("[data-guidance]")).toBeHidden();
  const title = host.locator("[name=title]");
  await expect(title).toHaveAttribute("placeholder", "Dinner at the Kingfisher");
  const error = host.locator(".invoices-transaction-name__error");
  await expect(error).toBeHidden();
  await title.fill("  ");
  await title.press("Tab");
  await expect(error).toBeVisible();
  await expect(host.locator("[data-guide-next]")).toBeDisabled();
  await sizeComposePane(host, 356);
  await capture(host, "missing-name");
  await sizeComposePane(host, 2128);
  await title.fill("Dinner at the Kingfisher");
  await expect(error).toBeHidden();
  await host.locator("[data-inline-categories]").getByRole("button", { name: "Meals" }).click();
  return title;
}

test("Guided Quote centers the choices and preserves the draft across widths", async ({
  world: { gm },
}) => {
  const host = await setUp(gm);
  const title = await nameQuote(host);
  await capture(host, "charge");
  await checkSize(host, 2128);
  await changePurpose(host);
  await chooseCategory(host);
  for (const width of [740, 356]) {
    await checkSize(host, width);
    await capture(host, "exchange-" + width);
  }
  await host.locator("[data-compose-view=full]").check();
  await expect(title).not.toHaveAttribute("placeholder");
  await expect(title).toHaveValue("Dinner at the Kingfisher");
  await host.locator("[data-compose-view=guided]").check();
  await expect(host.locator("[data-purpose] [value=exchange]")).toBeChecked();
  await host.locator("[data-guide-next]").click();
  await expect(host).toHaveAttribute("data-guided-step", "recipients");
});

async function seedService(gm) {
  await seedActor(gm);
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    name: "Guild courier",
    parameters: [{ name: "parcel", type: "number" }],
    terms: {
      source: { type: "text", text: "Deliver a sealed parcel." },
      price: [{ tender: '["actor","system.currency.gp",null,null]', amount: 5 }],
      rewards: [{ tenderId: '["actor","system.currency.sp",null,null]', parameter: "parcel" }],
    },
  });
  const placeId = await catalogRecord(gm, { kind: "place", name: "North Gate" });
  await catalogRecord(gm, {
    kind: "attachment",
    name: "North Gate courier",
    placeId,
    serviceId,
    terms: {},
  });
  await catalogRecord(gm, { kind: "variant", name: "Express delivery", serviceId, terms: {} });
}

async function selectCourier(host) {
  await selectEntry(host, "Service", "Guild courier");
  await expect(host.locator("[data-quote-field=attachmentId]")).toBeEnabled();
  await selectEntry(host, "Place", "North Gate");
  await selectEntry(host, "Variant", "Express delivery");
  await expect(host.locator("[data-quote-field=variantId]")).toContainText("Express delivery");
  await expect(host.locator("[data-step]:visible")).toHaveCount(8);
  await expect(host.locator("[data-category-picker]")).toHaveCount(0);
}

test("Guided Service starts with the catalog and expands after selection", async ({
  world: { gm },
}) => {
  await seedService(gm);
  const host = await guidedPane(gm, 2128);
  await host.getByRole("radio", { name: "Service quote" }).check();
  await expect(host.locator("[data-quote-field=serviceId]")).toBeVisible();
  await capture(host, "choose-service");
  await expect(host.locator("[data-quote-triggers] button:visible")).toHaveCount(1);
  await expect(host.locator(".invoices-quote-choice__start")).toBeVisible();
  await expect(host.locator("[data-guidance]")).toBeHidden();
  await expect(host.locator("[name=title]")).toBeHidden();
  await expect(host.locator("[data-guide-next]")).toBeDisabled();
  await selectCourier(host);
  await expect(host.locator("[data-draft-summary]")).toContainText("5 Gold");
  await expect(host.locator(".invoices-quote-choice__start")).toBeHidden();
  await expect(host.locator("[name=title]")).toBeVisible();
  for (const width of [2128, 740, 356]) {
    await sizeComposePane(host, width);
    await capture(host, "service-" + width);
    await expect(host.locator("[data-quote-triggers] button:visible")).toHaveCount(3);
  }
});
