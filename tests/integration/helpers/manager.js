import { captureUI } from "./evidence.js";
import { expect } from "./world.js";

const LEDGER = "Adventurer’s Ledger";

export async function openSettings(page) {
  const settings = page.locator("section.settings");
  if (!(await settings.isVisible())) {
    await page.locator('#sidebar-tabs [data-tab="settings"]').click();
  }
  await expect(settings).toBeVisible();
}

export function ledgerDialog(page) {
  return page.getByRole("dialog", { name: LEDGER, exact: true });
}

export async function dismissResolutionWarnings(page) {
  const notices = page
    .locator("#notifications .notification")
    .filter({ hasText: "requires a screen resolution" });
  await page.addLocatorHandler(notices.first(), () =>
    notices.evaluateAll((items) => items.forEach((item) => item.click())),
  );
}

// Most workflow fixtures exercise a single Compose pane. Layout tests use openLedger
// directly so they see the actual startup selection and window bounds.
export async function openManager(page, { guided = false } = {}) {
  const opening = !(await ledgerDialog(page).isVisible());
  const ledger = await openLedger(page);
  if (!opening || !(await ledger.evaluate((root) => root.classList.contains("invoices-gm-window"))))
    return ledger;
  const builtIn = ledger.locator("[data-workspace-saved] li:first-child [data-layout-load]");
  if ((await builtIn.getAttribute("aria-current")) !== "true") return ledger;
  await ledger.getByLabel("Layouts", { exact: true }).click();
  await ledger.getByRole("button", { name: "Focus", exact: true }).click();
  await ledger.getByLabel("Pane 1 destination").locator('[value="compose"]').click();
  if (!guided)
    await ledger.locator('[data-manager-panel="compose"]:visible [data-compose-view=full]').check();
  return ledger;
}

export async function openLedger(page) {
  const manager = ledgerDialog(page);
  if (!(await manager.isVisible())) {
    await page.locator("[data-invoice-manager]").click();
  }
  await expect(manager).toBeVisible();
  return manager;
}

export async function closeLedger(page) {
  await ledgerDialog(page).getByRole("button", { name: "Close Window" }).click();
  await expect(ledgerDialog(page)).toHaveCount(0);
}

export async function saveStartupLayout(ledger, name) {
  await ledger.getByLabel("Layouts", { exact: true }).click();
  await ledger.getByLabel("Layout name").fill(name);
  await ledger.getByRole("button", { name: "Save layout", exact: true }).click();
  const startup = ledger.getByRole("radio", { name: "Open " + name + " on launch" });
  await startup.check();
  await expect(ledger.locator("[data-workspace-picker]")).not.toHaveAttribute("aria-busy", "true");
  await expect(startup).toBeChecked();
  await startup.press("Escape");
}

export async function splitPlayerReports(ledger) {
  await ledger.getByLabel("Layouts", { exact: true }).click();
  await ledger.getByRole("button", { name: "Two columns" }).click();
  for (const [index, destination] of ["history", "statistics"].entries()) {
    const pane = ledger.getByLabel("Pane " + (index + 1) + " destination");
    const button = pane.locator('[value="' + destination + '"]');
    if ((await button.getAttribute("aria-current")) !== "true") await button.click();
  }
}

export async function openCurrencies(gm) {
  const ledger = await openManager(gm);
  await ledger
    .getByRole("navigation", { name: "Pane 1 destination" })
    .getByRole("button", { name: "Currencies", exact: true })
    .click();
  return ledger.locator('[data-manager-panel="currencies"]');
}

export async function captureManagerUI(page, info, name) {
  const notices = page.locator("#notifications .notification").filter({
    hasText:
      /requires a screen resolution|There is no Token in this Scene|Transaction sent\.|Transaction response submitted\.|Transaction for Cora:/,
  });
  await notices.evaluateAll((elements) => elements.forEach((notice) => notice.click()));
  await captureUI(page, info, name);
}

export async function previewDrop(
  gm,
  handle,
  target,
  info,
  { message, evidence, cancel, status = target.getByRole("status"), valid = true, inset = 20 },
) {
  await handle.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  const source = await handle.boundingBox();
  const paneBox = await target.boundingBox();
  const origin = { x: source.x + source.width / 2, y: source.y + source.height / 2 };
  await gm.mouse.move(origin.x, origin.y);
  await gm.mouse.down();
  try {
    await gm.mouse.move(paneBox.x + inset, paneBox.y + inset, { steps: 8 });
    await gm.mouse.move(paneBox.x + inset + 2, paneBox.y + inset + 2);
    await expect(status).toHaveText(message);
    if (valid) await expect(target).toHaveClass(/invoices-valid-drop/);
    else await expect(target).not.toHaveClass(/invoices-valid-drop/);
    if (evidence) await captureManagerUI(gm, info, evidence);
    if (cancel) await gm.mouse.move(origin.x, origin.y, { steps: 8 });
  } finally {
    await gm.mouse.up();
  }
}

export async function verifyManagerKeyboard(manager) {
  await manager.getByRole("button", { name: "Compose", exact: true }).focus();
  await manager.page().keyboard.press("ArrowRight");
  const invoices = manager.locator('[data-pane-destination][value="invoice"]:visible');
  await expect(invoices).toBeFocused();
  await manager.page().keyboard.press("ArrowRight");
  const catalog = manager.getByRole("button", { name: "Services", exact: true });
  await expect(catalog).toBeFocused();
  await manager.page().keyboard.press("ArrowLeft");
  await expect(invoices).toBeFocused();
  await manager.page().keyboard.press("ArrowRight");
  await manager.page().keyboard.press("Space");
  await expect(catalog).toHaveAttribute("aria-current", "true");
  await expect(manager.getByRole("button", { name: "New Service", exact: true })).toBeVisible();
}

export async function verifyManagerDisabled(gm) {
  await gm.evaluate(() =>
    game.settings.set("core", "moduleConfiguration", { "adventurers-ledger": false }),
  );
  await gm.reload();
  await gm.waitForFunction(() => game.ready && !game.modules.get("adventurers-ledger").active);
  const settings = gm.locator("section.settings");
  if (!(await settings.isVisible()))
    await gm.locator('#sidebar-tabs [data-tab="settings"]').click();
  await expect(settings).toBeVisible();
  await expect(gm.locator("[data-invoice-manager]")).toHaveCount(0);
}
export async function leaveCompose(page, destination) {
  await page
    .locator("#notifications .notification")
    .filter({ hasText: /requires a screen resolution/i })
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
  const control = page.locator(
    '[data-pane-controls]:visible:has([value="compose"][aria-current="true"])',
  );
  await control.locator(`[value="${destination}"]`).click();
}
export { paneBack } from "./pane-back.js";
