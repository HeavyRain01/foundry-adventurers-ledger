import { openCatalogSection } from "./helpers/catalog.js";
import { openManager } from "./helpers/manager.js";
import { expect, test } from "./helpers/world.js";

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
  if (width >= 828) {
    expect(button.y).toBeCloseTo(add.y, 0);
    expect(button.x - add.x - add.width).toBeCloseTo(12, 0);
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
