import { expect } from "@playwright/test";

function sizePane(pane, width) {
  return pane.evaluate((node, width) => {
    const style = node.style.cssText;
    node.style.width = width + "px";
    node.style.minWidth = width + "px";
    node.style.height = "320px";
    node.scrollTop = 0;
    return style;
  }, width);
}

export async function checkPinnedActions(pane, action, width, info, name) {
  const previous = await sizePane(pane, width);
  const header = pane.locator(".invoices-record-edit-header:visible");
  const grid = pane.locator("invoices-grid-controls:visible");
  const gridList = (await grid.count()) > 0;
  if (gridList) await grid.locator("[data-grid-lock]").press("Enter");
  const top = (await header.boundingBox()).y;
  await pane.evaluate((node) => {
    node.scrollTop = 180;
  });
  expect(await pane.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  if (gridList) await expect(grid.locator("[data-grid-row]")).toBeInViewport();
  else expect((await header.boundingBox()).y).toBeCloseTo(top, 0);
  for (const label of [action].flat()) {
    await expect(header.getByRole("button", { name: label, exact: true })).toBeInViewport({
      ratio: 1,
    });
  }
  if (Array.isArray(action)) await checkCurrencyRows(header, width);
  await pane.screenshot({ path: info.outputPath(name + "-" + width + ".png") });
  await pane.evaluate((node, style) => {
    node.style.cssText = style;
    node.scrollTop = 0;
  }, previous);
  if (gridList) await grid.locator("[data-grid-lock]").press("Enter");
}

async function checkCurrencyRows(header, width) {
  const buttons = header.getByRole("button");
  const rows = await buttons.evaluateAll((nodes) =>
    nodes.map((node) => Math.round(node.getBoundingClientRect().top / 4)),
  );
  expect(Math.abs(rows[0] - rows[1])).toBeLessThanOrEqual(1);
  expect(Math.abs(rows[2] - rows[3])).toBeLessThanOrEqual(1);
  expect(rows[2] - rows[0] > 1).toBe(width < 700);
  if (width >= 700) {
    const first = await buttons.first().boundingBox();
    expect(first.x).toBeCloseTo((await header.boundingBox()).x, 0);
    const stats = await buttons.nth(1).boundingBox();
    const restore = await buttons.nth(2).boundingBox();
    expect(stats.x + stats.width).toBeLessThanOrEqual(restore.x - 7);
  }
}

export async function checkScheduleHeader(panel, info) {
  const save = panel.locator("[data-schedule-save]");
  const selected = panel.locator("[data-recipient-pair]:checked").first();
  const user = await selected.getAttribute("data-recipient-id");
  const actor = await selected.getAttribute("data-actor-id");
  const recipient = panel.locator(
    '[data-recipient-pair][data-recipient-id="' + user + '"][data-actor-id="' + actor + '"]',
  );
  await recipient.uncheck();
  await expect(save).toBeDisabled();
  await recipient.check();
  await expect(save).toBeEnabled();
  for (const width of [412, 1100]) {
    await checkPinnedActions(panel, "Save and notify", width, info, "edit");
  }
}
