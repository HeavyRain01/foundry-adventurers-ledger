import { selectEntry } from "../helpers/catalog-choice.js";
import { seedCatalogFolders } from "../helpers/catalog-folders.js";
import { openComposePane, sizeComposePane } from "../helpers/compose-pane.js";
import { catalogRecord, seedVariations } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

async function prepareDraft(gm) {
  const { serviceId } = await seedCatalogFolders(gm);
  await seedVariations(gm, serviceId);
  const unfiled = await catalogRecord(gm, {
    kind: "service",
    name: "Stabling",
    terms: { source: { type: "text", text: "One night" } },
  });
  const form = await openComposePane(gm);
  await sizeComposePane(form, 1360);
  await form.getByRole("radio", { name: "Service quote", exact: true }).check();
  await selectEntry(form, "Service", /^Courier /);
  await selectEntry(form, "Place", /^North Gate /);
  await selectEntry(form, "Variant", /^Express /);
  await form.getByRole("spinbutton", { name: "parcel", exact: true }).fill("5");
  return { form, unfiled };
}

async function browse(form, info) {
  const trigger = form.locator("[data-quote-field=serviceId]");
  await trigger.press("Enter");
  const picker = form.locator("[data-quote-browser]");
  const search = picker.getByRole("searchbox");
  const path = picker.locator("[data-quote-path]");
  await picker.screenshot({ path: info.outputPath("root.png") });
  await picker.locator(".invoices-catalog-folder").press("Enter");
  await expect(path.getByRole("button", { name: "Services" })).toBeFocused();
  await search.fill("Courier");
  await expect(picker.locator("[data-quote-result]")).toHaveCount(1);
  await picker.screenshot({ path: info.outputPath("search.png") });
  await picker.locator("[data-folder-jump]").click();
  await expect(path).toContainText("Tretogor");
  await search.fill("Missing");
  await expect(picker.getByRole("status")).toBeVisible();
  await picker.screenshot({ path: info.outputPath("empty.png") });
  await expect(picker.getByRole("status")).toContainText("No matches in Tretogor");
  await expect(picker.getByRole("status")).toContainText("Clear search or go up a level.");
  await picker.locator("[data-quote-clear]").click();
  await expect(search).toBeFocused();
  await expect(search).toHaveAttribute("placeholder", "Search Tretogor");
  await expect(path).toContainText("Tretogor");
  await picker.screenshot({ path: info.outputPath("nested.png") });
  await picker.locator("[data-quote-close]").click();
  await expect(trigger).toBeFocused();
}

test("Browsing keeps a quote draft until an unfiled Service is chosen", async ({ world }, info) => {
  const { form, unfiled } = await prepareDraft(world.gm);
  const amount = form.locator('[data-catalog-prices] [data-currency-label="gp"]');
  await expect(amount).toHaveValue("5");
  await amount.fill("8");
  await browse(form, info);
  await expect(amount).toHaveValue("8");
  const place = form.locator("[data-quote-field=attachmentId]");
  const variation = form.locator("[data-quote-field=variantId]");
  await expect(place).toContainText("North Gate");
  await expect(variation).toContainText("Express");
  await form.locator("[data-quote-field=serviceId]").click();
  const picker = form.locator("[data-quote-browser]");
  await expect(picker.getByRole("searchbox")).toHaveValue("");
  await expect(picker.locator("[data-quote-path]")).toHaveText("Services");
  await picker.locator(`[data-quote-result="${unfiled}"]`).press("Space");
  await world.gm.getByRole("button", { name: "Discard and continue" }).click();
  await expect(form.locator("[data-quote-field=serviceId]")).toContainText("Stabling");
  await expect(place).toBeDisabled();
  await expect(variation).toBeDisabled();
  await expect(form.locator("select[name=attachmentId]")).toHaveValue("");
  await expect(form.locator("select[name=variantId]")).toHaveValue("");
});

async function checkGeometry(picker, width) {
  const at = async (selector) => {
    const origin = await picker.boundingBox();
    const box = await picker.locator(selector).first().boundingBox();
    return [box.x - origin.x, box.y - origin.y, box.width, box.height].map(Math.round);
  };
  expect((await picker.boundingBox()).width).toBe(width);
  expect(await at("[data-quote-search]")).toEqual([16, 16, width - 118, 40]);
  expect(await at("[data-quote-close]")).toEqual([width - 86, 16, 70, 40]);
  expect(await at("[data-quote-path]")).toEqual([16, 70, width - 32, 40]);
  expect(await at(".invoices-catalog-folder")).toEqual([16, 124, 294, 84]);
  return at;
}

async function checkPlaces(form, width, info) {
  const trigger = form.locator("[data-quote-field=attachmentId]");
  await trigger.click();
  const picker = form.locator("[data-quote-browser]");
  const direct = picker.locator('[data-quote-result=""]');
  await expect(direct).toContainText("Direct quote");
  await expect(direct.locator("img")).toBeHidden();
  await picker.screenshot({ path: info.outputPath("places-" + width + ".png") });
  const at = await checkGeometry(picker, width);
  await picker.locator(".invoices-catalog-folder").press("Space");
  await picker.getByRole("searchbox").fill("north");
  await picker.screenshot({ path: info.outputPath("north-" + width + ".png") });
  expect(await at("[data-quote-clear]")).toEqual([16, 70, 116, 40]);
  expect(await at("[data-folder-up]")).toEqual([16, 174, 112, 40]);
  expect(await at("[data-quote-result]")).toEqual([16, 226, 294, 84]);
  expect(await at(".invoices-folder-results")).toEqual([16, 322, width - 32, 56]);
  await expect(picker.locator(".invoices-folder-results")).toContainText("1 match");
  await picker.press("Escape");
  await expect(trigger).toBeFocused();
}

test("Service and linked Place pickers keep their layout at both widths", async ({
  world,
}, info) => {
  const { form } = await prepareDraft(world.gm);
  for (const width of [632, 326]) {
    await sizeComposePane(form, width);
    await form.locator("[data-quote-field=serviceId]").click();
    const picker = form.locator("[data-quote-browser]");
    await picker.screenshot({ path: info.outputPath("services-" + width + ".png") });
    await checkGeometry(picker, width);
    await picker.press("Escape");
    await checkPlaces(form, width, info);
  }
});
