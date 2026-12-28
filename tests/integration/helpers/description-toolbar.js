import { expect } from "./world.js";

export async function checkToolbar(editor) {
  const menu = editor.locator(".editor-menu");
  await expect(menu.locator("button").first()).toBeVisible();
  const geometry = await editor.evaluate((field) => {
    const toolbar = field.querySelector(".editor-menu");
    const content = field.querySelector("[contenteditable=true]").getBoundingClientRect();
    const box = field.getBoundingClientRect();
    const controls = Array.from(toolbar.querySelectorAll("button"))
      .map((button) => button.getBoundingClientRect())
      .filter((rect) => rect.width && rect.height);
    return {
      count: controls.length,
      rows: new Set(controls.map((rect) => Math.round(rect.top + rect.height / 2))).size,
      fits: controls.every(
        (rect) =>
          rect.left >= box.left - 1 &&
          rect.right <= box.right + 1 &&
          rect.bottom <= content.top + 1,
      ),
      contained:
        content.bottom <= box.bottom + 1 &&
        content.height > 0 &&
        toolbar.scrollWidth <= toolbar.clientWidth + 1,
    };
  });
  expect(geometry.count).toBeGreaterThan(10);
  expect(geometry.fits).toBe(true);
  expect(geometry.contained).toBe(true);
  return geometry;
}

async function expectCaret(content) {
  await expect(content).toBeFocused();
  await expect
    .poll(() =>
      content.evaluate((node) => {
        const selection = node.ownerDocument.getSelection();
        return selection.isCollapsed && selection.anchorNode?.textContent === "Guild delivery"
          ? selection.anchorOffset
          : -1;
      }),
    )
    .toBe(1);
}

export async function resizeDescription(pane, info) {
  const editor = pane.locator(".invoices-variation-editor [data-invoice-description]");
  const content = editor.locator("[contenteditable=true]");
  const keyboard = pane.page().keyboard;
  await content.click();
  await keyboard.press("ControlOrMeta+a");
  await keyboard.insertText("Guild delivery");
  await keyboard.press(process.platform === "darwin" ? "Meta+ArrowLeft" : "Home");
  await keyboard.press("ArrowRight");
  await expectCaret(content);
  const counts = new Set();
  for (const width of [960, 452, 348, 1400, 960]) {
    await pane.evaluate((node, size) => {
      node.style.width = size + "px";
      node.style.height = "820px";
    }, width);
    const { count, rows } = await checkToolbar(editor);
    counts.add(count);
    if (width <= 960) expect(rows).toBeGreaterThan(1);
    else expect(rows).toBe(1);
    await expectCaret(content);
    await editor.screenshot({ path: info.outputPath("description-" + width + ".png") });
  }
  expect(counts.size).toBe(1);
  await keyboard.press("x");
  await expect(content).toHaveText("Gxuild delivery");
}
