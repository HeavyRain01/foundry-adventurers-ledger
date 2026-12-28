import { seedLongHistory } from "./helpers/history-records.js";
import { history, incoming, seedActor } from "./helpers/invoice.js";
import { ledgerDialog, openManager } from "./helpers/manager.js";
import { expect, test } from "./helpers/world.js";

async function scrollPane(pane, position) {
  await pane.evaluate(async (element, top) => {
    element.scrollTop = top;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, position);
}

test("Layouts stays clickable above a docked History header", async ({ world: { gm } }) => {
  await seedLongHistory(gm, await seedActor(gm));
  const pane = await history(gm);
  const ledger = ledgerDialog(gm);
  await expect(pane.locator("[data-history-open]").first()).toBeVisible();
  await scrollPane(pane, 680);
  const header = pane.locator("[data-docked] [data-grid-row]");
  await expect(header).toBeInViewport();
  await ledger.getByLabel("Layouts", { exact: true }).click();
  const choice = ledger.getByRole("button", { name: "Two columns" });
  const [row, button] = await Promise.all([header.boundingBox(), choice.boundingBox()]);
  const centerY = button.y + button.height / 2;
  expect(centerY).toBeGreaterThan(row.y);
  expect(centerY).toBeLessThan(row.y + row.height);
  await choice.click();
  await expect(ledger.getByRole("separator")).toHaveCount(1);
});

async function capture(pane, width, info, state) {
  const name = [await pane.getAttribute("data-manager-panel"), width, state].join("-");
  const body = await pane.screenshot({ style: "#notifications, #tooltip { visibility: hidden; }" });
  await info.attach(name, { body, contentType: "image/png" });
}

async function checkScrollFrames(pane) {
  const offsets = await pane.evaluate((node) => {
    const row = node.querySelector("[data-grid-row]");
    const origin = node.getBoundingClientRect().top + node.clientTop;
    return [790, 710, 900, 680].map((top) => {
      node.scrollTop = top;
      // Measure before a scroll listener can compensate for the movement.
      return Math.abs(row.getBoundingClientRect().top - origin);
    });
  });
  expect(Math.max(...offsets)).toBeLessThanOrEqual(1);
}

async function checkHistoryFocus(pane, toggle) {
  const field = pane.locator('[name="status"]');
  await field.focus();
  await scrollPane(pane, 760);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(toggle).toBeFocused();
  await scrollPane(pane, 740);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await scrollPane(pane, 1);
  await expect(toggle).toBeInViewport();
  await expect(field).toBeHidden();
  await scrollPane(pane, 0);
  await expect(toggle).toBeVisible();
  await expect(field).toBeVisible();
}

async function checkLock(pane, header, toggle, width, info) {
  const lock = header.getByRole("button", { name: "Lock header" });
  await expect(lock).toHaveAttribute("aria-pressed", "false");
  await lock.press("Enter");
  await expect(lock).toHaveAttribute("aria-pressed", "true");
  await scrollPane(pane, 680);
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await capture(pane, width, info, "locked-expanded");
  await toggle.press("Space");
  await capture(pane, width, info, "locked-minimized");
  await scrollPane(pane, 0);
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await scrollPane(pane, 740);
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await lock.press("Space");
  await expect(lock).toHaveAttribute("aria-pressed", "false");
  await scrollPane(pane, 840);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await lock.press("Enter");
  await scrollPane(pane, 0);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await lock.press("Enter");
  await expect(toggle).toBeVisible({ visible: await hasHeaderRow(pane) });
}

const hasHeaderRow = async (pane) =>
  (await pane.locator("[data-folder-create], [data-history-order]").count()) > 0;

async function sizePane(pane, width) {
  await pane.evaluate((node, size) => {
    node.style.width = size + "px";
    node.style.maxWidth = "none";
    node.style.height = "480px";
  }, width);
}

async function checkCatalogAlignment(pane, width, info) {
  await sizePane(pane, width);
  const add = pane.locator("[data-catalog-add]");
  const lock = pane.locator("[data-grid-lock]");
  const toggle = pane.locator("[data-grid-toggle]");
  const top = async (control) => {
    await expect(control).toBeVisible();
    return (await control.boundingBox()).y;
  };
  await expect(add).toBeVisible();
  const offset = (await hasHeaderRow(pane)) ? 52 : 0;
  expect((await top(add)) - (await top(lock))).toBeCloseTo(offset, 0);
  await capture(pane, width, info, "default-unlocked");
  await lock.press("Enter");
  await expect(toggle).toBeVisible();
  for (const control of [lock, toggle]) {
    expect((await top(add)) - (await top(control))).toBeCloseTo(offset, 0);
    await expect(control).toBeInViewport({ ratio: 1 });
  }
  await capture(pane, width, info, "default-locked");
  await lock.press("Enter");
}

test("Catalog actions stay aligned with their header layout when locked", async ({
  world: { gm },
}, info) => {
  const ledger = await openManager(gm);
  for (const key of ["catalog", "categories", "places"]) {
    await ledger
      .locator(`[data-pane-controls]:visible [data-pane-destination][value="${key}"]`)
      .first()
      .press("Enter");
    const pane = ledger.locator(`[data-manager-panel="${key}"]:visible`).first();
    for (const width of [564, 320]) await checkCatalogAlignment(pane, width, info);
  }
});

async function checkGrid(pane, width, info) {
  const header = pane.locator("invoices-grid-controls:visible");
  await expect(header).toBeVisible();
  await sizePane(pane, width);
  const toggle = header.locator("[data-grid-toggle]");
  await scrollPane(pane, 0);
  await expect(toggle).toBeVisible({ visible: await hasHeaderRow(pane) });
  await checkLock(pane, header, toggle, width, info);
  await scrollPane(pane, 680);
  await expect(toggle).toHaveAccessibleName("Show controls");
  await expect(toggle).toHaveAttribute("title", "Show controls");
  await expect(toggle).toHaveText("");
  await expect(toggle).toBeInViewport();
  await checkScrollFrames(pane);
  await capture(pane, width, info, "minimized");
  await toggle.press("Enter");
  await expect(toggle).toHaveAccessibleName("Hide controls");
  await expect(toggle).toHaveAttribute("title", "Hide controls");
  await expect(toggle).toBeFocused();
  await toggle.press("Space");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await scrollPane(pane, 620);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await capture(pane, width, info, "expanded");
  if ((await pane.getAttribute("data-manager-panel")) === "history")
    await checkHistoryFocus(pane, toggle);
}

async function checkManagerGrids(ledger, info) {
  const catalogs = ["places", "catalog", "categories"];
  for (const key of [...catalogs, "history", "series", "statistics", "currencies"]) {
    await ledger
      .locator(`[data-pane-controls]:visible [data-pane-destination][value="${key}"]`)
      .first()
      .press("Enter");
    await checkGrid(
      ledger.locator(`[data-manager-panel="${key}"]:visible`).first(),
      key === "currencies" ? 484 : 828,
      info,
    );
  }
}

test("grid controls stay reachable in each scrolling GM pane and player report", async ({
  world: { gm, open },
}, info) => {
  await seedLongHistory(gm, await seedActor(gm));
  const ledger = await openManager(gm);
  // Give even a new world's short catalogs enough scroll range to exercise
  // the threshold without populating hundreds of documents.
  const content =
    "[data-manager-panel]:not([data-manager-panel=history]) :has(> invoices-grid-controls)::after";
  const style = { content: content + ' { content: ""; display: block; height: 1500px; }' };
  await gm.addStyleTag(style);
  await checkManagerGrids(ledger, info);
  const payer = await open("Payer");
  // The pending reminder in seedLongHistory opens the Ledger on sign-in.
  await expect(incoming(payer)).toBeVisible();
  await payer.addLocatorHandler(incoming(payer), (receipt) =>
    receipt.locator("[data-card-collection]").click(),
  );
  const player = ledgerDialog(payer);
  await payer.locator("#notifications .notification").evaluateAll((notices) => {
    for (const notice of notices) notice.click();
  });
  await expect(payer.locator("#notifications .notification")).toHaveCount(0);
  await payer.addStyleTag(style);
  await player.locator('[data-pane-controls]:visible [value="history"]').first().click();
  await checkGrid(player.locator('[data-manager-panel="history"]'), 412, info);
  const statistics = player.locator('[data-manager-panel="statistics"]');
  if (!(await statistics.isVisible()))
    await player.locator('[data-pane-controls]:visible [value="statistics"]').first().click();
  await checkGrid(statistics, 412, info);
});
