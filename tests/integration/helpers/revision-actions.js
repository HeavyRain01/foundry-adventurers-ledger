import { expect } from "@playwright/test";

export async function expandHistory(ledger, info) {
  const block = ledger.locator(".invoices-revision-history");
  const heading = block.locator(":scope > summary");
  await expect(block).toHaveJSProperty("open", false);
  await expect(block.locator("[data-revision]").first()).toBeHidden();
  if (info) {
    for (const width of [412, 828]) {
      await sizePane(block, width);
      await block.screenshot({ path: info.outputPath("collapsed-" + width + ".png") });
    }
    await heading.press("Enter");
    await expect(block.locator("[data-revision]").first()).toBeVisible();
    await heading.press("Space");
    await expect(block).toHaveJSProperty("open", false);
  }
  await heading.click();
  await expect(block).toHaveJSProperty("open", true);
  await expect(block.locator("[data-revision][open]")).toHaveCount(0);
  return block;
}

export async function checkRestoreActions(ledger, info) {
  const row = ledger.locator('[data-revision="2"]');
  const restore = row.locator("[data-restore-version]");
  const cancel = row.locator("[data-cancel-version]");
  const open = row.locator("[data-open-version]");
  await row.locator("summary").click();
  for (const width of [412, 828]) {
    await sizePane(row, width);
    await row.screenshot({ path: info.outputPath("restore-" + width + ".png") });
    const edge = await restore.boundingBox();
    await restore.press("Enter");
    await expect(cancel).toBeFocused();
    await expect(restore).toBeHidden();
    const left = await cancel.boundingBox();
    const right = await open.boundingBox();
    expect(left.y).toBe(right.y);
    expect(left.height).toBe(right.height);
    expect(right.x - left.x - left.width).toBeCloseTo(8);
    expect(right.x + right.width).toBeCloseTo(edge.x + edge.width);
    await row.screenshot({ path: info.outputPath("confirm-" + width + ".png") });
    await cancel.press("Space");
    await expect(restore).toBeFocused();
    await expect(open).toBeHidden();
  }
  await row.locator("summary").click();
}

async function sizePane(history, width) {
  await history.evaluate((root, width) => {
    const pane = root.closest("[data-manager-panel]");
    pane.style.inlineSize = pane.style.minInlineSize = pane.style.maxInlineSize = width + "px";
  }, width);
}

export async function captureHistory(ledger, info) {
  const history = ledger.locator(".invoices-revision-history");
  for (const width of [412, 828]) {
    await sizePane(history, width);
    await history.screenshot({ path: info.outputPath("restored-" + width + ".png") });
  }
}
