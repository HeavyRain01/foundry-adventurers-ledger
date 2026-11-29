import { captureUI } from "./evidence.js";
import { openSettings } from "./invoice.js";
import { expect } from "./world.js";

export async function openManager(gm) {
  await openSettings(gm);
  await gm.locator("[data-invoice-manager]").click();
  const manager = gm.getByRole("dialog", { name: "Transaction Manager" });
  await expect(manager).toBeVisible();
  return manager;
}

export async function captureManagerUI(page, info, name) {
  const notices = page.locator("#notifications .notification").filter({
    hasText:
      /requires a screen resolution|There is no Token in this Scene|Transaction sent\.|Transaction for Cora:/,
  });
  await notices.evaluateAll((elements) => elements.forEach((notice) => notice.click()));
  await captureUI(page, info, name);
}

export async function verifyManagerKeyboard(manager) {
  await manager.getByRole("button", { name: "Compose", exact: true }).focus();
  await manager.page().keyboard.press("Tab");
  const catalog = manager.getByRole("button", { name: "Catalog", exact: true });
  await expect(catalog).toBeFocused();
  await manager.page().keyboard.press("Shift+Tab");
  await expect(manager.getByRole("button", { name: "Compose", exact: true })).toBeFocused();
  await manager.page().keyboard.press("Tab");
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
