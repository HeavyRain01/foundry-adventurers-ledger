import { paneBack } from "../helpers/pane-back.js";
import { seedActor } from "../helpers/invoice.js";
import { openManager } from "../helpers/manager.js";
import { matchPaneWidth } from "../helpers/place-detail.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

async function seedCategory(gm, name, description, image, services) {
  const categoryId = await catalogRecord(gm, { kind: "category", name, description, image });
  for (const [serviceName, icon] of services)
    await catalogRecord(gm, {
      kind: "service",
      name: serviceName,
      image: icon,
      categoryId,
      parameters: [],
      terms: {},
    });
  return categoryId;
}

async function captureCategory(card, info, width, columns) {
  await card.page().setViewportSize({ width: width + 100, height: 1080 });
  await matchPaneWidth(card, card.page(), width);
  await checkArtworkGrip(card);
  const tiles = card.locator(".invoices-linked-service");
  const boxes = await Promise.all((await tiles.all()).map((tile) => tile.boundingBox()));
  expect(new Set(boxes.map((box) => box.x)).size).toBe(columns);
  expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await card.screenshot({
    path: info.outputPath("category-" + width + ".png"),
    style: "#notifications { visibility: hidden }",
  });
}

async function checkArtworkGrip(card) {
  const media = card.locator("[data-category-drag-media]");
  const grip = media.locator("[draggable=true]");
  const image = media.locator("img");
  const artwork = await image.boundingBox();
  const handle = await grip.boundingBox();
  expect(handle.x + handle.width).toBeLessThan(artwork.x);
  expect(handle.y).toBeCloseTo(artwork.y, 0);
  expect(handle.height).toBeCloseTo(artwork.height, 0);
  await image.evaluate((element) => element.decode());
  await watchArtworkPreview(grip);
  await grip.dragTo(card.locator(".invoices-linked-services-heading"));
  await expect(grip).toHaveAttribute("data-artwork-preview", "true");
}

function watchArtworkPreview(grip) {
  return grip.evaluate((element) => {
    element.addEventListener(
      "dragstart",
      (event) => {
        const transfer = event.dataTransfer;
        const native = transfer.setDragImage.bind(transfer);
        transfer.setDragImage = (preview, x, y) => {
          const pixels = preview.getContext("2d").getImageData(0, 0, preview.width, preview.height);
          element.dataset.artworkPreview = String(
            preview.isConnected &&
              preview.width <= 96 &&
              pixels.data.some((channel) => channel > 0),
          );
          native(preview, x, y);
        };
      },
      { capture: true, once: true },
    );
  });
}

async function seedExamples(gm) {
  await seedActor(gm);
  const alchemy = await seedCategory(
    gm,
    "Alchemy",
    "Oils, poultices, and reagents prepared to order.",
    "",
    [
      ["Herbal poultice", "icons/tools/laboratory/bowl-herbs-green.webp"],
      ["Oil preparation", "icons/consumables/potions/potion-flask-corked-yellow.webp"],
      ["Reagent assay", ""],
    ],
  );
  const transport = await seedCategory(
    gm,
    "Transport",
    "Travel and delivery across the city.\nUse this category for couriers and ferry crossings.",
    "icons/environment/settlement/tavern.webp",
    [
      ["Guild courier delivery", "icons/environment/settlement/tavern.webp"],
      ["River ferry passage", ""],
    ],
  );
  return { alchemy, transport };
}

test("Category cards wrap with the pane and open service details or a selected draft", async ({
  world,
}, info) => {
  const { gm } = world;
  const { alchemy, transport } = await seedExamples(gm);
  const ledger = await openManager(gm);
  await ledger.getByRole("button", { name: "Categories", exact: true }).click();
  const categories = ledger.locator('[data-manager-panel="categories"]:visible');
  const card = categories.locator(".invoices-category-detail");
  await categories.locator(`[data-catalog-detail="${alchemy}"]`).click();
  await captureCategory(card, info, 960, 3);
  await card.locator("[data-card-collection]").click();
  await categories.locator(`[data-catalog-detail="${transport}"]`).click();
  await captureCategory(card, info, 1280, 2);
  await captureCategory(card, info, 412, 1);
  const name = "Guild courier delivery";
  await card.getByRole("button", { name, exact: true }).press("Enter");
  const service = ledger.locator(".invoices-service-card-profile");
  await expect(service.getByRole("heading", { name, exact: true })).toBeVisible();
  await (await paneBack(service)).click();
  const start = card.getByRole("button", { name: "Start transaction for " + name });
  await expect(start).toHaveCSS("width", "44px");
  await start.press("Enter");
  await expect(ledger.locator("[data-quote-field=serviceId]:visible")).toContainText(name);
});
