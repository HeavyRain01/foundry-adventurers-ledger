import { resizeDescription } from "../helpers/description-toolbar.js";
import { openCatalog, openCatalogSection } from "../helpers/catalog.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

async function captureSticky(pane, width, info, name) {
  await pane.evaluate((element, size) => {
    element.style.width = size + "px";
    element.style.height = "420px";
    element.scrollTop = 0;
  }, width);
  const header = pane.locator(".invoices-record-edit-header:visible");
  const subject = {
    Services: "Service",
    Categories: "Category",
    Places: "Place",
    Variation: "Variation",
  }[name];
  await expect(header.locator("[aria-current=page]")).toHaveText("Edit " + subject);
  const top = (await header.boundingBox()).y;
  await pane.evaluate((element) => {
    element.scrollTop = 200;
  });
  expect(await pane.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  expect((await header.boundingBox()).y).toBeCloseTo(top, 0);
  await expect(header.getByRole("button", { name: "Save changes" })).toBeInViewport();
  expect(await header.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await pane.screenshot({ path: info.outputPath(name + "-" + width + ".png") });
}

test("Record actions stay in the pane during Service, Variation, Category and Place edits", async ({
  world,
}, info) => {
  const { gm } = world;
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    name: "Guild courier delivery",
    terms: {},
  });
  await catalogRecord(gm, { kind: "variant", name: "Express", serviceId, terms: {} });
  const categoryId = await catalogRecord(gm, { kind: "category", name: "Transport" });
  const placeId = await catalogRecord(gm, { kind: "place", name: "Courier Guild Hall" });
  const ledger = await openCatalog(gm);
  for (const [section, id, width] of [
    ["Services", serviceId, 1000],
    ["Categories", categoryId, 594],
    ["Places", placeId, 452],
  ]) {
    await openCatalogSection(ledger, section);
    const kind = { Services: "service", Categories: "category", Places: "place" }[section];
    await ledger.locator(`[data-${kind}-edit="${id}"]:visible`).click();
    const pane = ledger
      .locator("[data-manager-panel]:visible")
      .filter({ has: ledger.page().locator(".invoices-record-edit-header") });
    await captureSticky(pane, width, info, section);
    if (section === "Services") await checkVariationAndArchive(pane, info);
    await pane.locator(".invoices-record-edit-header [data-catalog-cancel]").click();
  }
});

async function checkVariationAndArchive(pane, info) {
  await checkInputRemoval(pane, info);
  const archive = pane.getByRole("button", { name: "Archive service" });
  await archive.click();
  const confirm = pane.page().getByRole("dialog", { name: "Archive service?" });
  await expect(confirm.getByText("Guild courier delivery")).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(archive).toBeFocused();
  await pane.locator("[data-variation-edit]").first().click();
  await expect(archive).toBeHidden();
  await pane.locator('[data-variation-mode="description"]').selectOption("custom");
  await pane.locator('[data-variation-mode="price"]').selectOption("custom");
  await resizeDescription(pane, info);
  await captureSticky(pane, 960, info, "Variation");
  await captureSticky(pane, 452, info, "Variation");
  await pane.locator("[data-variation-cancel]").click();
  await pane.page().locator(".invoices-draft-dialog [value=discard]").click();
}

async function checkInputRemoval(pane, info) {
  const add = pane.locator("[data-parameter-add]");
  await add.click();
  const row = pane.locator(".invoices-service-input").last();
  await row.locator('[name="parameterName"]').fill("parcels");
  await row.locator('[name="parameterType"]').selectOption("number");
  const remove = row.getByRole("button", { name: "Remove input" });
  const action = await remove.boundingBox();
  const type = await row.locator("select").boundingBox();
  expect(action.x).toBeGreaterThanOrEqual(type.x + type.width);
  expect(Math.abs(action.y + action.height / 2 - type.y - type.height / 2)).toBeLessThan(8);
  await row.screenshot({ path: info.outputPath("service-input-row.png") });
  await remove.press("Enter");
  await expect(add).toBeFocused();
}
