import { openCatalog } from "../helpers/catalog.js";
import { matchPaneWidth } from "../helpers/place-detail.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

const image = "icons/environment/settlement/tavern.webp";

async function preview(pane, name, keyboard) {
  const trigger = pane.getByRole("button", { name: "Preview artwork for " + name, exact: true });
  if (keyboard) await trigger.press("Space");
  else await trigger.click();
  const popout = pane.page().locator(".image-popout");
  await expect(popout.locator(".window-title")).toHaveText(name);
  await expect(popout.locator("figure img")).toHaveAttribute("src", image);
  await popout.getByRole("button", { name: "Close Window" }).press("Enter");
  await expect(trigger).toBeFocused();
}

async function capture(pane, info, width, name) {
  await matchPaneWidth(pane, pane.page(), width);
  await pane
    .page()
    .locator("#notifications .notification")
    .filter({ hasText: /resolution/i })
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
  await info.attach(name, { body: await pane.screenshot(), contentType: "image/png" });
}

test("configured and inherited artwork opens from catalog grids and details", async ({
  world,
}, info) => {
  test.setTimeout(120_000);
  const { gm } = world;
  const { categoryId, serviceId, variantId, placeId } = await seedArtwork(gm);
  const ledger = await openCatalog(gm);
  const pane = ledger.locator("[data-manager-panel=catalog]");
  await capture(pane, info, 1180, "Service grid wide");
  await preview(pane, "Courier", false);
  await capture(pane, info, 452, "Service grid narrow");
  await expect(pane.getByRole("button", { name: "Preview artwork for No artwork" })).toHaveCount(0);
  await pane.locator(`[data-catalog-detail="${serviceId}"]`).click();
  await capture(pane, info, 700, "Service detail");
  await preview(pane, "Courier", true);
  await preview(pane, "Express", true);
  await pane.locator(`[data-catalog-detail="${variantId}"]`).click();
  await capture(pane, info, 452, "Variation detail");
  await preview(pane, "Express", false);
  await checkCollection(ledger, "places", "Guild Hall", placeId, info);
  await checkCollection(ledger, "categories", "Transport", categoryId, info);
});

async function checkCollection(ledger, destination, name, id, info) {
  await ledger.getByLabel("Pane 1 destination").locator(`[value="${destination}"]`).press("Enter");
  const pane = ledger.locator(`[data-manager-panel="${destination}"]`);
  await capture(pane, info, destination === "places" ? 452 : 564, destination + " grid");
  await preview(pane, name, true);
  await pane.locator(`[data-catalog-detail="${id}"]`).click();
  await capture(pane, info, 594, destination + " detail");
  await preview(pane, name, false);
  if (destination === "places") {
    await preview(pane, "Courier", true);
    await pane
      .locator(".invoices-place-detail [data-catalog-detail].invoices-summary-link")
      .click();
    await preview(pane, "Express", false);
  }
}

async function seedArtwork(gm) {
  const categoryId = await catalogRecord(gm, { kind: "category", name: "Transport", image });
  const serviceId = await catalogRecord(gm, {
    kind: "service",
    name: "Courier",
    image,
    categoryId,
    terms: {},
  });
  const variantId = await catalogRecord(gm, {
    kind: "variant",
    name: "Express",
    serviceId,
    terms: {},
  });
  await catalogRecord(gm, { kind: "service", name: "No artwork", terms: {} });
  const placeId = await catalogRecord(gm, { kind: "place", name: "Guild Hall", image });
  await catalogRecord(gm, { kind: "attachment", name: "Courier", placeId, serviceId, terms: {} });
  return { categoryId, serviceId, variantId, placeId };
}
