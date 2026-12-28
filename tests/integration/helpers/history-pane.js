import { expect } from "./world.js";

export async function sizeHistoryPane(panel, width) {
  await panel.page().setViewportSize({ width: Math.max(1440, width + 400), height: 1600 });

  const body = panel.locator(".invoices-history");

  await panel.evaluate((host, paneWidth) => {
    host.style.boxSizing = "content-box";
    host.style.width = paneWidth + "px";
    host.style.minWidth = paneWidth + "px";
    host.style.padding = "0";
    if (host.closest(".invoices-player-ledger"))
      host.parentElement.style.gridTemplateColumns = paneWidth + "px minmax(0, 1fr)";
  }, width);
  await expect.poll(async () => Math.round((await body.boundingBox()).width)).toBe(width);

  return body;
}

export async function capturePane(panel, width, info, name) {
  const body = await sizeHistoryPane(panel, width);
  const notices = panel.page().locator("#notifications .notification");

  await notices.evaluateAll((rows) => rows.forEach((row) => row.click()));
  await expect(notices).toHaveCount(0);

  const path = info.outputPath(name + ".png");

  await body.screenshot({
    path,
    style:
      '.invoices-player-ledger [data-manager-panel="statistics"], #tooltip { visibility: hidden; }',
  });
  await info.attach(name, { path, contentType: "image/png" });
}
