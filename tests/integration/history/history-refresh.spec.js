import { history, historyRecord, incoming, issue, seedActor } from "../helpers/invoice.js";
import { expect, test } from "../helpers/world.js";

test("Open History updates both roles when a player pays", async ({ world }) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const title = "Harbor dues";

  await issue(gm, seed, title, 5);

  const observer = await payer.context().newPage();

  await observer.goto(payer.url());
  await observer.waitForFunction(() => game.ready);

  const detail = await historyRecord(observer, title);
  const grid = await history(gm);
  const status = grid.getByRole("combobox", { name: "Status" });

  await status.selectOption("pending");
  await expect(grid.locator("[data-history-open]")).toHaveText(title);
  await expect(detail.locator(".invoices-history-status")).toHaveText("Pending");
  await expect(detail.getByRole("button", { name: "Reopen invoice" })).toHaveCount(0);
  await incoming(payer).getByRole("button", { name: "Pay full balance" }).click();
  await expect(detail.locator(".invoices-history-status")).toHaveText("Paid", { timeout: 10000 });
  await expect(detail.getByText("Confirmed payments", { exact: true }).locator("+ dd")).toHaveText(
    "5 gp",
  );
  await expect(grid.getByText("No matching records")).toBeVisible({ timeout: 10000 });
  await expect(status).toHaveValue("pending");
  await observer.close();
});

test("History polling recovers a missed invoice event in the standalone window", async ({
  world,
}) => {
  const { gm } = world;
  const seed = await seedActor(gm);

  await issue(gm, seed, "Lantern oil", 2);
  await gm.evaluate(() =>
    game.modules
      .get("adventurers-ledger")
      .api.openHistory()
      .then(() => true),
  );

  const history = gm.getByRole("dialog", { name: "Transaction history", exact: true });

  await history.locator("[data-history-open]").click();

  const badge = history.locator(".invoices-history-status");

  await expect(badge).toHaveText("Pending");
  await gm.evaluate(missJournalEvent);
  await expect(badge).toHaveText("Declined", { timeout: 45000 });
});

// Change this client's document source without dispatching a journal hook.
async function missJournalEvent() {
  const { createVault } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/invoice-vault.js"
  );
  const { INVOICE_FLAG } = await import(
    "/modules/adventurers-ledger/scripts/infrastructure/persistence/journals/journal-records-core.js"
  );
  const [invoice] = await game.modules.get("adventurers-ledger").api.listInvoices();
  const sealed = await createVault().encode({ ...invoice, status: "denied" });

  game.journal
    .get(invoice.id)
    .updateSource({ ["flags.adventurers-ledger." + INVOICE_FLAG]: sealed });
}
