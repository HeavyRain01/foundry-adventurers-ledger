import { openManager } from "./helpers/manager.js";
import { catalogRecord } from "./helpers/service-list.js";
import { expect, test } from "./helpers/world.js";

test("Compose and service cards share Back in just the pane that navigated", async ({
  world: { gm },
}, info) => {
  const id = await catalogRecord(gm, { kind: "service", name: "Ferry crossing" });
  const ledger = await openManager(gm);
  const control = ledger.locator("[data-pane-controls]").first();
  const back = control.getByRole("button", { name: "Back", exact: true });
  await expect(back).toBeDisabled();
  await twoColumns(ledger);
  const other = ledger.locator("[data-pane-controls]").nth(1);
  await control.locator('[value="catalog"]').click();
  const service = ledger.locator('[data-pane-key="catalog~2"]');
  await service.locator(`[data-catalog-detail="${id}"]`).first().click();
  await expect(service.getByRole("heading", { name: "Ferry crossing" })).toBeVisible();
  await control.locator('[value="compose"]').click();
  await expect(back).toBeEnabled();
  await captureEnabled(control, back, info);
  await back.press("Enter");
  await expect(service.getByRole("heading", { name: "Ferry crossing" })).toBeVisible();
  await back.press("Space");
  await expect(service.locator(`[data-catalog-detail="${id}"]`).first()).toBeVisible();
  await back.click();
  await expect(control).toHaveAttribute("data-instance", "compose");
  await expect(back).toBeDisabled();
  await expect(other).toHaveAttribute("data-instance", "catalog");
  await expect(other.locator("[data-pane-back]")).toBeDisabled();
  await captureControls(control, info, "compose-disabled", 500);
});

async function twoColumns(ledger) {
  const menu = ledger.getByLabel("Layouts", { exact: true });
  await menu.click();
  await ledger.getByRole("button", { name: "Two columns" }).click();
}

async function captureControls(control, info, name, width) {
  const original = await control.evaluate((node, size) => {
    const prior = node.style.width;
    node.style.width = size + "px";
    return prior;
  }, width);
  try {
    await control.screenshot({ path: info.outputPath(name + ".png") });
  } finally {
    await control.evaluate((node, value) => {
      node.style.width = value;
    }, original);
  }
}

async function captureEnabled(control, back, info) {
  await captureControls(control, info, "compose-enabled", 500);
  await back.press("Tab");
  await back.press("Shift+Tab");
  await back.focus();
  await captureControls(control, info, "compose-focused", 500);
}
