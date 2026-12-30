import { expect, test } from "../helpers/world.js";

test("manual migration fixtures produce a linked transaction and batch", async ({ world }) => {
  const { gm } = world;
  const path = "/modules/adventurers-ledger/tests/integration/journals/migration.js";
  await gm.route("**" + path, (route) =>
    route.fulfill({ path: "tests/integration/journals/migration.js" }),
  );
  const seed = () => gm.evaluate(async (url) => (await import(url)).seed(), path);
  await seed();
  await expect(seed()).rejects.toThrow("pending migration");
  await gm.reload();
  const dialog = gm.getByRole("dialog").filter({ hasText: "You need to migrate your data" });
  await expect(dialog.locator("li")).toHaveText(["Transactions (1)", "Transaction Batches (1)"]);
  await dialog.getByRole("button", { name: "Migrate", exact: true }).click();
  await expect(gm.getByText("Adventurer’s Ledger data migration complete.")).toBeVisible();
  const linked = await gm.evaluate(() => {
    const entry = game.journal.getName("[Migration test] Ferry fare");
    const { record } = entry.getFlag("adventurers-ledger", "invoice");
    return game.journal.get(record.snapshot.batch.id).name;
  });
  expect(linked).toBe("[Migration test] River crossing");
});
