import { compose } from "./invoice.js";
import { fillRewards } from "./rewards.js";
import { sendAndOpen, transactionReview } from "./review.js";
import { expect } from "./world.js";

export async function createSeries(gm, actorId, description, name, rewards = []) {
  const form = await compose(gm, { actorId, description, amount: 4 });
  await form.locator("[name=title]").fill(name);
  await fillRewards(form, rewards);
  const panel = form.locator("xpath=ancestor::*[@data-transaction][1]");
  await panel.getByRole("radio", { name: "Recurring", exact: true }).check();
  await panel.getByRole("radio", { name: "Daily", exact: true }).check();
  await panel
    .locator("[data-date=first] input")
    .fill(await panel.locator("[data-date=second] input").inputValue());
  await form.getByRole("button", { name: "Review transaction" }).click();
  const review = transactionReview(form);
  await sendAndOpen(review, "Schedule delivery");
  const series = () => gm.evaluate(() => game.modules.get("adventurers-ledger").api.listSeries());
  await expect.poll(series).toHaveLength(1);
  return { panel, series: (await series())[0] };
}

export function readInvoices(page) {
  return page.evaluate(() => game.modules.get("adventurers-ledger").api.listInvoices());
}
