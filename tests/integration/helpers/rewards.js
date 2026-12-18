import { history } from "./invoice.js";
import { capturePane } from "./history-pane.js";
import { dropCatalogDocument } from "./catalog.js";
import { expect } from "@playwright/test";

export function lootStacks(id) {
  const items = game.actors
    .get(id)
    .items.filter((entry) => ["Amber bead", "Jade ring"].includes(entry.name));
  return items.map((entry) => [entry.name, entry.system.quantity]).sort();
}

export async function seedBeads({ actorId, sourceId }) {
  await game.actors
    .get(actorId)
    .createEmbeddedDocuments("Item", [
      { name: "Amber bead", type: "loot", system: { quantity: 4 }, flags: { core: { sourceId } } },
    ]);
}

export async function checkLootHistory(page, info, role) {
  const panel = await history(page);
  const strip = panel.locator('[data-side="rewards"] invoices-term-strip').first();
  const labels = await strip.evaluate((node) => node.entries.map((entry) => entry.title));
  for (const name of ["Amber bead", "Jade ring"])
    expect(labels.filter((label) => label.includes(name))).toEqual(["6 " + name]);
  await panel.locator(".invoices-history-record-card__title").first().click();
  const rewards = panel.locator('[data-history-term-target="rewards"] + dd');
  for (const name of ["Amber bead", "Jade ring"])
    await expect(
      rewards.locator("span.invoices-history-entity").filter({ hasText: name }),
    ).toHaveText(["6 " + name]);
  await capturePane(panel, 412, info, role);
}

export async function checkGroupedLoot(popup, count) {
  const tiles = popup.locator(".invoices-reward-indicator");
  await expect(tiles).toHaveCount(count);
  for (const name of ["Amber bead", "Jade ring"]) {
    const tile = tiles.filter({ hasText: name });
    await expect(tile).toHaveCount(1);
    await expect(tile.locator("strong")).toHaveText("+6");
  }
}

export async function checkRewardLayout(section, info) {
  await expect(section.locator("[data-loot-picker]")).toHaveCount(0);
  const fields = section.locator("[data-currency-amount]");
  await section
    .locator(".invoices-currency-amount__label span")
    .last()
    .evaluate((label) => {
      label.textContent = "Фальшивая монета";
    });
  const tops = await fields.evaluateAll((nodes) =>
    nodes.map((node) => Math.round(node.getBoundingClientRect().top)),
  );
  expect(new Set(tops).size).toBe(1);
  await section.screenshot({ path: info.outputPath("wide.png") });
}

export async function expectRejectedReward(composer, uuid) {
  const gm = composer.page();
  await composer.locator("[data-rewards] [data-term-drop]").evaluate((target, uuid) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/plain", JSON.stringify({ type: "Item", uuid }));
    target.dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer }));
  }, uuid);
  await expect(gm.locator("#notifications")).toContainText("Check each reward source");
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
    } else {
      await dropCatalogDocument(composer.locator("[data-rewards] [data-term-drop]"), source.uuid);
    }
    await row.locator('[name="rewardAmount"]').fill(String(amount));
  }
}
