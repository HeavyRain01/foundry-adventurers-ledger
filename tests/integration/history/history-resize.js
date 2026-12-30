import { expect } from "../helpers/world.js";

async function populateGrid(card) {
  await card.evaluate((source) => {
    for (let copy = 0; copy < 100; copy++) {
      const clone = source.cloneNode(true);

      clone.dataset.resizeFixture = "";
      for (const more of clone.querySelectorAll("[data-term-more]")) {
        more.before(more.nextElementSibling.content);
        more.hidden = true;
      }
      source.parentElement.append(clone);
    }
  });
}

export async function profileWindowResize(card, info) {
  const ledger = card.page().locator(".invoices-gm-window");

  await ledger.locator('[data-action="toggleFullScreen"]').click();
  await populateGrid(card);
  await expect(
    ledger.locator('[data-resize-fixture] [data-term-more="price"]').first(),
  ).toBeVisible();
  await measureDrag(ledger, info);

  const last = ledger.locator("[data-resize-fixture]").last();

  await last.scrollIntoViewIfNeeded();
  await expect(last.locator('[data-term-more="price"]')).toBeVisible();
  await ledger
    .locator("[data-resize-fixture]")
    .evaluateAll((cards) => cards.forEach((card) => card.remove()));
  await ledger.locator('[data-action="toggleFullScreen"]').click();
}

async function measureDrag(ledger, info) {
  const page = ledger.page();
  const bounds = await ledger.locator(".window-resize-handle").boundingBox();
  const start = await ledger.boundingBox();
  const label = ledger.locator("[data-available-width]");
  const originalText = await label.textContent();
  const widthText = await label.evaluateHandle((element) => element.firstChild);
  const session = await page.context().newCDPSession(page);

  await session.send("Performance.enable");
  await page.mouse.move(bounds.x + 10, bounds.y + 10);
  await page.mouse.down();

  const before = await session.send("Performance.getMetrics");
  const began = Date.now();

  await page.mouse.move(bounds.x + 210, bounds.y + 60, { steps: 32 });
  await page.mouse.up();

  const elapsed = Date.now() - began;
  const after = await session.send("Performance.getMetrics");

  await recordResize(info, before, after, elapsed);
  await session.detach();
  expect((await ledger.boundingBox()).width).toBeGreaterThan(start.width + 100);
  await expect(label).not.toHaveText(originalText);
  expect(await widthText.evaluate((node) => node.isConnected)).toBe(true);
  await widthText.dispose();
}

async function recordResize(info, before, after, elapsed) {
  const result = { elapsed };

  for (const name of [
    "LayoutCount",
    "LayoutDuration",
    "RecalcStyleDuration",
    "ScriptDuration",
    "TaskDuration",
  ]) {
    const value = (metrics) => metrics.metrics.find((metric) => metric.name === name).value;

    result[name] = value(after) - value(before);
  }
  await info.attach("window-resize-profile", {
    body: JSON.stringify(result),
    contentType: "application/json",
  });
}
