import { seedActor } from "../helpers/invoice.js";
import { catalogRecord } from "../helpers/service-list.js";
import { openStatisticsPlayer, recordsFor, seedStatistics } from "../helpers/statistics.js";
import { closeLedger, openLedger, splitPlayerReports } from "../helpers/manager.js";
import { expect, test } from "../helpers/world.js";

async function frame(page, role, width, height, info) {
  const ledger = await openLedger(page);
  if (role === "gm")
    await expect(
      ledger.getByLabel("Pane 1 destination").locator("[aria-current=true]"),
    ).toHaveAttribute("value", "catalog");
  await page
    .locator("#notifications .notification")
    .evaluateAll((notices) => notices.forEach((notice) => notice.click()));
  await page.setViewportSize({ width: 1180, height: 740 });
  await ledger.screenshot({ path: info.outputPath(role + "-full.png") });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await ledger.getByRole("button", { name: "Exit full screen" }).click();
  await expect(ledger).toHaveCSS("width", width + "px");
  await expect(ledger).toHaveCSS("height", height + "px");
  await ledger.screenshot({ path: info.outputPath(role + "-minimum.png") });
  await checkGrip(page, ledger, width);
  await ledger.getByLabel("Minimize Ledger").press("Enter");
  await expect(ledger).toHaveClass(/\bminimized\b/);
  await ledger.screenshot({ path: info.outputPath(role + "-minimized.png") });
  await ledger.getByLabel("Restore Ledger").press("Enter");
  await expect(ledger).toHaveCSS("width", width + 16 + "px");
  await restoreFullScreen(page, ledger, width);
  return ledger;
}

async function restoreFullScreen(page, ledger, width) {
  await ledger.getByLabel("Enter full screen").click();
  await ledger.getByLabel("Minimize Ledger").click();
  await expect(ledger).toHaveClass(/\bminimized\b/);
  await page.setViewportSize({ width: 1180, height: 740 });
  await ledger.getByLabel("Restore Ledger").click();
  await expect(ledger).toHaveCSS("width", "1180px");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(ledger).toHaveCSS("width", "1440px");
  await ledger.getByLabel("Exit full screen").click();
  await expect(ledger).toHaveCSS("width", width + 16 + "px");
}

async function checkGrip(page, ledger, width) {
  const grip = ledger.getByLabel("Resize Ledger (arrow keys)");
  await grip.press("ArrowLeft");
  await expect(ledger).toHaveCSS("width", width + "px");
  await grip.press("ArrowRight");
  await expect(ledger).toHaveCSS("width", width + 16 + "px");
  const box = await grip.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 32, y + 16);
  await page.mouse.up();
  await expect(ledger).toHaveCSS("width", width + 48 + "px");
  await grip.press("ArrowLeft");
  await grip.press("ArrowLeft");
}

async function saveFocus(ledger) {
  await ledger.getByLabel("Layouts", { exact: true }).click();
  await ledger.getByRole("button", { name: "Focus", exact: true }).click();
  await expect(ledger.getByLabel("Layout name")).toBeHidden();
  await ledger.getByLabel("Layouts", { exact: true }).click();
  await ledger.getByLabel("Layout name").fill("Personal");
  await ledger.getByRole("button", { name: "Save layout", exact: true }).click();
  await ledger.getByRole("button", { name: "Two columns" }).click();
  await ledger.getByLabel("Layouts", { exact: true }).click();
  await ledger.getByRole("button", { name: "Personal", exact: true }).press("Enter");
  await expect(ledger.getByLabel("Layouts", { exact: true })).toBeFocused();
  await expect(ledger.getByLabel("Layout name")).toBeHidden();
  await expect(ledger.locator('[data-manager-panel="statistics"]')).toBeHidden();
}

async function seedWorkspace(world) {
  const player = await openStatisticsPlayer(world.gm, world.open);
  const actor = await seedActor(world.gm);
  const records = recordsFor(actor, 0);
  records[0].snapshot.description = "Stable and feed";
  await world.gm.evaluate(seedStatistics, records);
  await catalogRecord(world.gm, {
    kind: "service",
    name: "Guild courier delivery",
    terms: {
      source: { type: "text", text: "Deliver sealed parcels across the city." },
      price: [],
      rewards: [],
    },
  });
  return player;
}

test("player workspace preferences and GM and player window controls", async ({ world }, info) => {
  const player = await seedWorkspace(world);
  await frame(world.gm, "gm", 960, 600, info);
  const workspace = await openLedger(player);
  await splitPlayerReports(workspace);
  const record = await openFeed(workspace);
  await expect(record).toBeVisible();
  const ledger = await frame(player, "player", 840, 560, info);
  const grip = ledger.getByLabel("Resize Ledger (arrow keys)");
  for (let step = 0; step < 8; step++) await grip.press("ArrowRight");
  const divider = ledger.getByRole("separator");
  await divider.press("Enter");
  const input = ledger.locator('[name="paneWidth"]');
  await input.fill("440");
  await input.press("Enter");
  await expect(divider).toHaveAttribute("aria-valuenow", "440");
  await expect(divider).toBeFocused();
  await ledger.getByLabel("Leave room for the Foundry sidebar").click();
  await expect(ledger.locator('[data-manager-panel="statistics"]')).toBeVisible();
  await expect(record).toBeVisible();
  await saveFocus(ledger);
  await closeLedger(player);
  await openLedger(player);
  await expect(ledger.locator('[data-manager-panel="statistics"]')).toBeHidden();
  const other = await openLedger(await world.open("Bystander"));
  await expect(other.locator('[data-manager-panel="pending"]')).toBeVisible();
  await expect(other.getByRole("separator")).toHaveCount(0);
});

async function dragDivider(player, divider) {
  const box = await divider.boundingBox();
  await player.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await player.mouse.down();
  await player.mouse.move(box.x + box.width / 2 + 36, box.y + box.height / 2);
  await player.mouse.up();
}

async function windowedPlayer(player) {
  const ledger = await openLedger(player);
  await splitPlayerReports(ledger);
  await ledger.getByLabel("Exit full screen").click();
  const grip = ledger.getByLabel("Resize Ledger (arrow keys)");
  for (let step = 0; step < 11; step++) await grip.press("ArrowDown");
  for (let step = 0; step < 10; step++) await grip.press("ArrowRight");
  await player
    .locator("#notifications .notification")
    .evaluateAll((notices) => notices.forEach((notice) => notice.click()));
  return ledger;
}

test("player resizes and restores a populated two-pane workspace", async ({ world }, info) => {
  const player = await seedWorkspace(world);
  const ledger = await windowedPlayer(player);
  const view = ledger.locator(".invoices-player-ledger");
  const layouts = ledger.getByLabel("Layouts", { exact: true });
  await layouts.click();
  await ledger.getByLabel("Layout name").fill("My ledger");
  await ledger.getByRole("button", { name: "Save layout", exact: true }).click();
  await view.screenshot({ path: info.outputPath("layouts-menu.png") });
  await layouts.click();
  const record = await openFeed(ledger);
  const divider = ledger.getByRole("separator");
  const initial = Number(await divider.getAttribute("aria-valuenow"));
  await divider.press("Enter");
  await view.screenshot({ path: info.outputPath("exact-width.png") });
  await ledger.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(divider).toBeFocused();
  await dragDivider(player, divider);
  await expect(divider).toHaveAttribute("aria-valuenow", String(initial + 36));
  await layouts.click();
  await ledger.getByRole("button", { name: "My ledger", exact: true }).click();
  await expect(divider).toHaveAttribute("aria-valuenow", String(initial));
  await expect(record).toBeVisible();
});

async function openFeed(ledger) {
  const history = ledger.locator('[data-manager-panel="history"]:visible');
  await history.getByLabel("Sort by").selectOption({ label: "Real time" });
  await history
    .locator(".invoices-history-record-card__title")
    .filter({ hasText: "Stable and feed" })
    .click();
  return history.locator(".invoices-history-record");
}
