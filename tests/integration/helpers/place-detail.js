import { expect } from "./world.js";

export async function capturePlaceDetail(
  linked,
  gm,
  info,
  name = "place-detail-594px",
  width = 594,
) {
  const pane = linked.locator("xpath=ancestor::*[@data-manager-panel]");
  await matchPaneWidth(pane, gm, width);
  const notices = gm
    .locator("#notifications .notification")
    .filter({ hasText: /screen resolution|increase your resolution/i });
  if (gm.viewportSize().width < 1024)
    await notices
      .first()
      .waitFor({ state: "visible", timeout: 2000 })
      .catch(() => {});
  await notices.evaluateAll((notes) => notes.forEach((note) => note.click()));
  await expect(notices).toHaveCount(0);
  await info.attach(name, {
    body: await pane.screenshot(),
    contentType: "image/png",
  });
}

export async function matchPaneWidth(pane, gm, expectedWidth, columns = 1) {
  await expect
    .poll(async () => {
      const width = Math.round((await pane.boundingBox()).width);
      if (width !== expectedWidth) {
        const viewport = gm.viewportSize();
        await gm.setViewportSize({
          ...viewport,
          width: viewport.width + columns * (expectedWidth - width),
        });
      }
      return width;
    })
    .toBe(expectedWidth);
}
export async function captureEditor(editor, info, fileName) {
  await editor.screenshot({
    path: info.outputPath(fileName),
    style: "#notifications { visibility: hidden }",
  });
}
