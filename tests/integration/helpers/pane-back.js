import { expect } from "@playwright/test";

export async function paneBack(content) {
  const panel = content.locator("xpath=ancestor-or-self::*[@data-manager-panel][1]");
  const key = await panel.getAttribute("data-pane-key");
  return key
    ? content.page().locator(`[data-pane-controls][data-instance="${key}"] [data-pane-back]`)
    : panel.getByRole("button", { name: "Back", exact: true });
}

export async function checkPlayerBack(panel) {
  const back = await paneBack(panel);
  await expect(back).toBeEnabled();
  await back.press("Enter");
  await expect(
    panel.locator("[data-history-open]").filter({ hasText: "Guild courier delivery" }),
  ).toBeFocused();
  await expect(back).toBeEnabled();
  await back.press("Space");
  await expect(panel.page().locator('[data-manager-panel="pending"]:visible')).toBeVisible();
  const pendingBack = panel
    .page()
    .locator('[data-pane-controls][data-instance="pending"] [data-pane-back]');
  await pendingBack.press("Enter");
  await expect(panel).toBeVisible();
  await expect(back).toBeDisabled();
}
