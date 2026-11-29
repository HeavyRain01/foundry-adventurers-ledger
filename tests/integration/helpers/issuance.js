import { openManager } from "./manager.js";
import { fillRewards } from "./rewards.js";
import { expect } from "./world.js";

export async function openIssuance(gm, mode) {
  const manager = await openManager(gm);
  await manager.getByRole("button", { name: mode, exact: true }).click();
  return manager.locator("[data-manager-panel]:visible");
}

export async function fillQuote(panel, actorId, description) {
  await panel.getByRole("combobox", { name: "Actor", exact: true }).selectOption(actorId);
  await panel.getByLabel("Description").fill(description);
  await panel.getByLabel(/Amount/).fill("4");
}

export async function createSeries(gm, actorId, description, name, rewards = []) {
  const panel = await openIssuance(gm, "Recurring transactions");
  await fillQuote(panel, actorId, description);
  if (rewards.length) await fillRewards(panel, rewards);
  await panel.getByLabel("Series name").fill(name);
  await panel.getByLabel("Repeat every N days").fill("2");
  await panel.getByRole("button", { name: "Create series" }).click();
  await expect(panel.getByText(name, { exact: true })).toBeVisible();
  const [series] = await gm.evaluate(() => game.modules.get("adventurers-ledger").api.listSeries());
  return { panel, series };
}

export function readInvoices(page) {
  return page.evaluate(() => game.modules.get("adventurers-ledger").api.listInvoices());
}
