import { matchPaneWidth } from "../helpers/place-detail.js";
import { expect } from "../helpers/world.js";

export async function checkEditorLayout(pane, captureAtWidth) {
  const editor = pane.locator(".invoices-terms-override-editor");
  for (const width of [452, 720, 960, 1900, 2204, 2528]) {
    await captureAtWidth(width);
    await checkColumnPlacement(editor, width);
    await checkOverrides(editor, width);
    const cards = editor.locator(".invoices-catalog-inputs__entry");
    await expect(cards).toHaveCount(4);
    const first = await cards.nth(0).boundingBox();
    const second = await cards.nth(1).boundingBox();
    expect(second.y).toBe(first.y);
    expect(second.x).toBeGreaterThan(first.x + first.width);
    const select = await editor.locator("[data-variation-mode=price]").boundingBox();
    const restore = await editor.locator("[data-restore-inheritance=price]").boundingBox();
    const gap =
      width === 452 ? restore.y - select.y - select.height : restore.x - select.x - select.width;
    expect(gap).toBeGreaterThanOrEqual(7);
  }
  await editor.locator("[data-restore-inheritance=price]").press("Enter");
  await expect(editor.locator("[data-variation-mode=price]")).toBeFocused();
  await expect(editor.locator("[data-variation-mode=price]")).toHaveValue("inherit");
}

async function checkOverrides(editor, width) {
  const inputs = await editor.locator(".invoices-catalog-inputs").boundingBox();
  const rows = editor.locator("[data-override-input]");
  await expect(rows).toHaveCount(2);
  const first = await rows.first().boundingBox();
  const second = await rows.last().boundingBox();
  if (width >= 1900 || width === 720) {
    expect(first.x - inputs.x - inputs.width).toBe(12);
    expect(first.y).toBe(inputs.y);
  } else {
    expect(first.y).toBeGreaterThan(inputs.y + inputs.height);
    expect(first.x).toBe(inputs.x);
  }
  if (width >= 1900) {
    expect(second.y).toBe(first.y);
    expect(second.x - first.x - first.width).toBe(12);
    const toggles = await rows.getByRole("checkbox").all();
    expect((await toggles[0].boundingBox()).y).toBe((await toggles[1].boundingBox()).y);
  }
  for (const row of await rows.all()) {
    const box = await row.getByRole("checkbox").boundingBox();
    const label = await row.locator("label span").boundingBox();
    expect(box.height).toBe(box.width);
    expect(Math.abs(box.y + box.height / 2 - label.y - label.height / 2)).toBeLessThan(1);
    expect(await row.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
}

export async function checkActiveOverrides(pane, info) {
  await checkOverrides(pane, 2528);
  await pane.locator(".invoices-terms-override-editor__inputs").screenshot({
    path: info.outputPath("wide-overrides.png"),
  });
}

async function checkColumnPlacement(editor, width) {
  const inputs = await editor.locator(".invoices-catalog-inputs").boundingBox();
  const image = await editor.locator("[data-variation-media]").boundingBox();
  const description = await editor.locator("[data-variation-mode=description]").boundingBox();
  const price = await editor.locator("[data-variation-mode=price]").boundingBox();
  expect(inputs.y).toBeGreaterThanOrEqual(image.y + image.height);
  expect(description.y).toBeGreaterThanOrEqual(inputs.y + inputs.height);
  if (width < 960) {
    expect(price.x).toBe(description.x);
    expect(price.y).toBeGreaterThan(description.y);
  } else {
    expect(price.x).toBeGreaterThanOrEqual(inputs.x + inputs.width);
    expect(price.y).toBeLessThan(inputs.y);
  }
}

export async function capture(pane, info, name, width) {
  const gm = pane.page();
  await gm.setViewportSize({ width: width + 100, height: 1100 });
  await matchPaneWidth(pane, gm, width);
  await gm
    .locator("#notifications .notification")
    .filter({ hasText: /resolution/i })
    .evaluateAll((nodes) => nodes.forEach((node) => node.click()));
  const path = info.outputPath(name + "-" + width + ".png");
  if (name === "variation-editor") {
    await pane.locator(".invoices-terms-override-editor__inputs").screenshot({
      path: info.outputPath("overrides-" + width + ".png"),
    });
  }
  await pane.screenshot({ path });
  await info.attach(name + " " + width, { path, contentType: "image/png" });
}
