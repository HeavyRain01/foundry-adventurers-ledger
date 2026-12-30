import { expect, test } from "../helpers/world.js";
import { seedActor, history } from "../helpers/invoice.js";
import { seedHistorySamples } from "../helpers/history-records.js";
import { capturePane } from "../helpers/history-pane.js";

async function setDates(panel, from, through) {
  await panel.getByRole("combobox", { name: "Date range", exact: true }).selectOption("custom");

  const editor = panel.getByRole("dialog", { name: "Custom date range" });

  await editor.getByLabel("From", { exact: true }).fill(from);
  await editor.getByLabel("Through", { exact: true }).fill(through);
  await editor.getByRole("button", { name: "Apply" }).click();

  return editor;
}

test("History combines inclusive issue dates, status and type and restores the applied range", async ({
  world,
}, info) => {
  const { gm } = world;

  await prepareDates(world);

  const panel = await history(gm);

  const range = panel.getByRole("combobox", { name: "Date range", exact: true });

  await expect(range).toHaveValue("lifetime");
  await setDates(panel, "2026-03-11", "2026-03-12");

  const cards = panel.locator(".invoices-history-record-card");

  await expect(cards).toHaveCount(2);
  await expect(panel.locator("[data-filter-count]")).toHaveText("2 records");
  await panel.getByLabel("Transaction type").selectOption("recurring");
  await expect(cards).toHaveCount(1);

  const title = cards.locator("[data-history-open]");

  await title.press("Space");
  await panel.locator("[data-card-collection]").press("Enter");
  await expect(title).toBeFocused();
  await expect(range).toHaveValue("applied");

  const editor = await setDates(panel, "2026-03-12", "2026-03-11");

  await expect(editor.locator("[aria-invalid=true]")).toBeVisible();
  await editor.press("Escape");
  await expect(range).toBeFocused();
  await setDates(panel, "2026-03-12", "2026-03-12");
  await expect(panel.getByText("No matching records")).toBeVisible();
  await expect(panel.locator("[data-filter-count]")).toHaveText("0 records");
  await panel.getByLabel("Transaction type").selectOption("regular");
  await expect(cards).toHaveCount(1);
  await capturePane(panel, 412, info, "applied-one-day");
});

async function prepareDates({ gm, open }) {
  const seed = await seedActor(gm, { shared: true });

  await open("Payer");
  await gm.evaluate(() => game.settings.set("adventurers-ledger", "gameTimeProvider", "disabled"));
  await seedHistorySamples(gm, seed);
}
