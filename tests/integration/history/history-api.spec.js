import { seedActor } from "../helpers/invoice.js";
import { closeLedger, ledgerDialog, openManager } from "../helpers/manager.js";
import { seedHistorySamples } from "../helpers/history-records.js";
import { expect, test } from "../helpers/world.js";

function issued() {
  return game.modules.get("adventurers-ledger").api.listInvoices();
}

async function checkFilters(dialog, isGM) {
  const values = (name) =>
    dialog
      .locator('[name="' + name + '"] option')
      .evaluateAll((options) => options.map((option) => option.value));

  expect(await values("type")).toEqual(
    isGM ? ["", "regular", "mass", "recurring", "shared"] : ["", "regular", "recurring", "shared"],
  );
  expect(await values("range")).toEqual(["lifetime", "day", "week", "month", "year", "custom"]);
  expect(await values("clock")).toEqual(["game", "real"]);
  expect(await values("groupBy")).toEqual(["none", "day", "week", "month"]);
}

async function checkDialog(page, isGM) {
  const before = await page.evaluate(issued);
  const result = await page.evaluate(async () => {
    const app = await game.modules.get("adventurers-ledger").api.openHistory();

    return { id: app.id, rendered: app.rendered };
  });
  const dialog = page.getByRole("dialog", {
    name: isGM ? "Transaction history" : "My history",
    exact: true,
  });
  const records = dialog.locator("[data-history-open]");

  expect(result).toEqual({ id: "adventurers-ledger-history", rendered: true });
  await expect(records).toHaveCount(isGM ? 4 : 2);
  await checkFilters(dialog, isGM);
  await expect(dialog.locator('[name="recipientId"]')).toHaveCount(isGM ? 1 : 0);
  await expect(dialog.locator("[data-history-release-locks]")).toHaveCount(isGM ? 1 : 0);
  await dialog.getByLabel("Group by").selectOption("month");
  await dialog.getByRole("button", { name: "Newest first" }).press("Space");
  await dialog.getByLabel("Status", { exact: true }).selectOption("paid");
  await expect(records).toHaveText(["Stable and feed"]);
  await records.first().press("Enter");
  await expect(dialog.locator("[data-copy-transaction]")).toHaveCount(isGM ? 1 : 0);
  await dialog.locator("[data-card-collection]").press("Enter");
  await expect(records.first()).toBeFocused();
  await expect(dialog.getByLabel("Group by")).toHaveValue("month");
  await dialog.locator('[data-action="done"]').click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(issued)).toEqual(before);
}

test("openHistory returns a scoped, read-only dialog for each role", async ({ world }) => {
  const seed = await seedActor(world.gm, { shared: true });

  await seedHistorySamples(world.gm, seed);
  await checkDialog(world.gm, true);

  const payer = await world.open("Payer");

  // Joining delivers the saved reminder in Pending and records a view.
  // Complete that workflow before measuring what openHistory changes.
  await expect(ledgerDialog(payer).locator("[data-issued-id]")).toBeVisible();
  await expect
    .poll(async () => {
      const invoices = await payer.evaluate(issued);
      const partial = invoices.find((row) => row.status === "partial");

      return partial?.history.events.some((event) => event.type === "viewed");
    })
    .toBe(true);
  await closeLedger(payer);
  await checkDialog(payer, false);
});

async function twoPanes(ledger) {
  await ledger.getByLabel("Layouts", { exact: true }).click();
  await ledger.getByRole("button", { name: "Two columns" }).click();
  for (const index of [1, 2])
    await ledger
      .getByLabel("Pane " + index + " destination")
      .locator('[value="history"]')
      .click();
}

test("History panes retain independent filters, ordering and focus during refresh", async ({
  world,
}) => {
  const { gm } = world;
  const seed = await seedActor(gm, { shared: true });

  await seedHistorySamples(gm, seed);

  const ledger = await openManager(gm);

  await twoPanes(ledger);

  const panes = ledger.locator('[data-manager-panel="history"]:visible');
  const first = panes.first();
  const second = panes.last();

  await expect(panes).toHaveCount(2);
  await first.getByLabel("Group by").selectOption("none");
  await first.getByRole("button", { name: "Newest first" }).press("Enter");
  await first.getByLabel("Status", { exact: true }).selectOption("paid");
  await expect(first.locator("[data-history-open]")).toHaveCount(1);

  const refresh = ledger.locator(
    '[data-pane-controls][data-instance="history"] [data-pane-refresh]',
  );

  await refresh.press("Enter");
  await expect(refresh).toBeFocused();
  await expect(first.getByLabel("Group by")).toHaveValue("none");
  await expect(first.getByRole("button", { name: "Oldest first" })).toBeVisible();
  await expect(second.getByLabel("Group by")).toHaveValue("day");
  await expect(second.getByRole("button", { name: "Newest first" })).toBeVisible();
  await expect(second.locator("[data-history-open]")).toHaveCount(4);
});
