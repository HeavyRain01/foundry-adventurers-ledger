import { openCatalogSection } from "../helpers/catalog.js";
import { seedCatalogFolders } from "../helpers/catalog-folders.js";
import { openManager } from "../helpers/manager.js";
import { expect, test } from "../helpers/world.js";

async function checkFolderHeader(pane, width, info) {
  await pane.evaluate((node, size) => {
    node.style.inlineSize = size + "px";
    node.style.maxInlineSize = "none";
  }, width);

  const service = (await pane.getAttribute("data-manager-panel")) === "catalog";
  const at = async (selector) => {
    const box = await pane.locator(selector).first().boundingBox();
    const origin = await pane.boundingBox();

    return [box.x - origin.x, box.y - origin.y, box.width, box.height].map(Math.round);
  };

  await expect(pane.locator("[data-folder-card]").first()).toBeVisible();
  await pane.screenshot({
    path: info.outputPath((service ? "services" : "places") + width + ".png"),
  });
  expect(await at("[data-catalog-add]")).toEqual([16, 56, 140, 40]);
  expect(await at("[data-folder-create]")).toEqual([168, 56, 140, 40]);
  expect(await at(".invoices-filter-block")).toEqual([16, 154, width - 32, 104]);

  const searchWidth = service ? 332 : Math.min(width - 64, 384);

  expect(await at(".invoices-search-field")).toEqual([32, 170, searchWidth, 40]);
  if (service) {
    expect(await at("[name=category]")).toEqual([372, 170, 136, 40]);
    expect(await at("[name=status]")).toEqual([516, 170, 136, 40]);
  }
  expect(await at("[data-folder-card]")).toEqual([width === 412 ? 13 : 20, 274, 386, 188]);
  expect(await pane.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
}

test("Services and Places folder headers match their pane widths", async ({ world }, info) => {
  await seedCatalogFolders(world.gm);

  const ledger = await openManager(world.gm);

  await openCatalogSection(ledger, "Services");
  await checkFolderHeader(ledger.locator("[data-manager-panel=catalog]:visible"), 828, info);
  await openCatalogSection(ledger, "Places");

  const places = ledger.locator("[data-manager-panel=places]:visible");

  for (const width of [828, 412]) await checkFolderHeader(places, width, info);
});

async function checkActions(pane, width, info, state) {
  await pane.evaluate((node, size) => {
    node.style.inlineSize = size + "px";
    node.style.maxInlineSize = "none";
    node.style.height = "480px";
  }, width);

  const starter = pane.locator("[data-starter-open]");

  await expect(starter).toHaveCSS("width", "154px");
  await expect(starter).toHaveCSS("height", "40px");

  const button = await starter.boundingBox();
  const add = await pane.locator("[data-catalog-add]").boundingBox();
  const folder = await pane.locator("[data-folder-create]").boundingBox();

  if (width >= 828) {
    expect(button.y).toBeCloseTo(add.y, 0);
    expect(folder.y).toBeCloseTo(add.y, 0);
    expect(folder.x - add.x - add.width).toBeCloseTo(12, 0);
    expect(button.x - folder.x - folder.width).toBeCloseTo(12, 0);
  } else {
    expect(button.y).toBeGreaterThanOrEqual(add.y + add.height);
  }
  if (width === 828) await pane.screenshot({ path: info.outputPath(state + ".png") });
}

test("Starter catalog stays compact across resize, lock and scroll", async ({ world }, info) => {
  const ledger = await openManager(world.gm);

  await openCatalogSection(ledger, "Services");

  const pane = ledger.locator('[data-manager-panel="catalog"]');

  await world.gm.addStyleTag({
    content: '.invoices-services-list::after { content: ""; display: block; height: 1500px; }',
  });
  for (const width of [2304, 320, 828]) await checkActions(pane, width, info, "unlocked");

  const lock = pane.locator("[data-grid-lock]");

  await lock.press("Enter");
  await checkActions(pane, 828, info, "locked");
  await pane.evaluate((node) => (node.scrollTop = 680));

  const controls = pane.locator("invoices-grid-controls");

  await expect(controls).toHaveAttribute("data-docked", "");
  await checkActions(pane, 828, info, "docked");
  await pane.locator("[data-grid-toggle]").press("Space");
  await expect(pane.locator("[data-starter-open]")).toBeHidden();
  await lock.press("Enter");
  await pane.evaluate((node) => (node.scrollTop = 0));
  await expect(controls).not.toHaveAttribute("data-docked", "");
  await checkActions(pane, 828, info, "restored");
});
