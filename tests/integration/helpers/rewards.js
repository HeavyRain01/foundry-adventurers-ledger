import { expect } from "@playwright/test";

export async function expectRejectedReward(composer, uuid) {
  const gm = composer.page();
  await composer.locator("[data-rewards] [data-term-drop]").click();
  const picker = gm.getByRole("dialog", { name: "Choose an item or active effect" });
  await picker.getByLabel("Item or effect UUID").fill(uuid);
  await picker.getByRole("button", { name: "Choose an option" }).click();
  await expect(gm.locator("#notifications")).toContainText("Check each reward source");
  await expect(picker).toBeVisible();
  await expect(composer.locator("[data-reward-lines] > div")).toHaveCount(0);
}

export async function fillRewards(composer, lines) {
  const summary = composer.locator("[data-rewards]:not([open]) > summary");
  if (await summary.isVisible()) await summary.click();
  let rowIndex = 0;
  for (const [source, amount] of lines) {
    const columns = composer.locator("[data-rewards] [data-currency-columns]");
    if (typeof source === "string" && (await columns.count())) {
      await composer
        .locator("[data-rewards]")
        .locator('[data-currency-label="' + source + '"]')
        .fill(String(amount));
      continue;
    }
    const row = composer.locator("[data-reward-lines] > div").nth(rowIndex++);
    if (typeof source === "string") {
      await composer.locator("[data-reward-add-currency]").click();
      await row.locator('[name="rewardTender"]').selectOption({ label: source });
    } else if (await composer.locator("[data-rewards] [data-term-drop]").count()) {
      await composer.locator("[data-rewards] [data-term-drop]").click();
      const picker = composer.page().locator('[name="itemUuid"]');
      await picker.fill(source.uuid);
      await picker.press("Enter");
    } else {
      await composer.getByRole("button", { name: "Add item or effect reward" }).click();
      await row.getByLabel("Item or effect UUID").fill(source.uuid);
    }
    await row.locator('[name="rewardAmount"]').fill(String(amount));
  }
}
