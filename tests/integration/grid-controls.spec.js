import { seedHistorySamples } from "./helpers/history-records.js";
import { seedActor } from "./helpers/invoice.js";
import { openManager } from "./helpers/manager.js";
import { expect, test } from "./helpers/world.js";

async function scrollPane(pane, position) {
  await pane.evaluate(async (element, top) => {
    element.scrollTop = top;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, position);
}

async function seedLongHistory(gm) {
  await seedHistorySamples(gm, await seedActor(gm));
  await gm.evaluate(async () => {
    const records = await game.modules.get("adventurers-ledger").api.listInvoices();
    const payer = game.users.find((user) => user.name === "Payer");
    const original = game.journal.get(
      records.find((row) => row.snapshot.recipientId === payer.id && !row.snapshot.series).id,
    );
    const copies = Array.from({ length: 24 }, () => {
      const copy = original.toObject();
      delete copy._id;
      return copy;
    });
    await foundry.documents.JournalEntry.createDocuments(copies);
  });
}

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
  await expect(toggle).toBeHidden();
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
  await expect(toggle).toBeHidden();
}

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
  const top = async (control) => (await control.boundingBox()).y;
  await expect(add).toBeVisible();
  expect(Math.abs((await top(lock)) - (await top(add)))).toBeLessThanOrEqual(1);
  await capture(pane, width, info, "default-unlocked");
  await lock.press("Enter");
  await expect(toggle).toBeVisible();
  for (const control of [lock, toggle]) {
    expect(Math.abs((await top(control)) - (await top(add)))).toBeLessThanOrEqual(1);
    await expect(control).toBeInViewport({ ratio: 1 });
  }
  await capture(pane, width, info, "default-locked");
  await lock.press("Enter");
}

test("New aligns with the lock and chevron in default catalog headers", async ({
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
  await expect(toggle).toBeHidden();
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
  for (const key of [
    "places",
    "catalog",
    "categories",
    "history",
    "series",
    "statistics",
    "currencies",
  ]) {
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
  await seedLongHistory(gm);
  const ledger = await openManager(gm);
  // Give even a new world's short catalogs enough scroll range to exercise
  // the threshold without populating hundreds of documents.
  const content =
    "[data-manager-panel]:not([data-manager-panel=history]) :has(> invoices-grid-controls)::after";
  const style = { content: content + ' { content: ""; display: block; height: 1500px; }' };
  await gm.addStyleTag(style);
  await checkManagerGrids(ledger, info);
  const payer = await open("Payer");
  const player = await openManager(payer);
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
