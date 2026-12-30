import { expect, test } from "../helpers/world.js";
import { historyRecord, seedActor } from "../helpers/invoice.js";
import { seedStatistics } from "../helpers/statistics.js";
import { viewStatistics, chooseDisplay } from "../helpers/conversion.js";

async function seedCoins(gm) {
  const seed = await seedActor(gm);
  const sourceId = "Compendium.pf2e.equipment-srd.Item.";
  const grants = [
    ["JuNPeK5Qm1w6wpb4", 1],
    ["5Ew82vBF9YfaiY9f", 5],
    ["lzJ8AVhRcbFul5fh", 2],
  ];
  const rewards = grants.map(([id, amount]) => ({
    kind: "currency",
    label: "Recorded coin",
    sourceId: sourceId + id,
    amount,
  }));
  const snapshot = {
    version: 7,
    title: "Mint delivery",
    description: "Recorded before a change of labels",
    recipientId: seed.payerId,
    recipientName: "Payer",
    actorId: seed.actorId,
    actorName: "Cora",
    lines: [],
    rewards,
  };

  await gm.evaluate(seedStatistics, [{ snapshot, payments: [{ day: 6, amounts: [] }] }]);
}

test("10.7f PF2e reports historical coin grants in the selected denomination", async ({
  world,
}) => {
  const { gm } = world;

  await seedCoins(gm);

  const view = await viewStatistics(gm, 828);

  await view.getByLabel("Rewards", { exact: true }).check();
  await expect(view.locator(".invoices-tender-totals li")).toHaveCount(1);
  await expect(view.locator(".invoices-tender-totals")).toContainText("≈11");

  const platinum = await gm.evaluate(() => game.i18n.localize(CONFIG.PF2E.currencies.pp));

  await chooseDisplay(view, "Convert to " + platinum);
  await expect(view.locator(".invoices-tender-totals")).toContainText("≈1");
  await chooseDisplay(view, "Separate currencies");
  await expect(view.locator(".invoices-tender-totals li")).toHaveCount(3);
});

test("PF2e History copies older currency grants by source into the matching reward fields", async ({
  world,
}) => {
  const { gm } = world;

  await seedCoins(gm);

  // Older grants have no captured game-time date for the History card.
  const record = await historyRecord(gm, "Mint delivery", { realTime: true });

  await record.getByRole("button", { name: "Copy to Compose" }).press("Enter");

  const rewards = gm.locator('[data-manager-panel="compose"]:visible [data-rewards]');

  for (const [label, amount] of [
    ["Platinum", "1"],
    ["Silver", "5"],
    ["Copper", "2"],
  ]) {
    await expect(rewards.locator('[data-currency-label="' + label + '"]')).toHaveValue(amount);
  }
  await expect(rewards.locator('[data-currency-label="Gold"]')).toHaveValue("");

  const invoices = await gm.evaluate(() =>
    game.modules.get("adventurers-ledger").api.listInvoices(),
  );

  expect(invoices).toHaveLength(1);
  expect(invoices[0].snapshot.rewards.map((line) => line.label)).toEqual(
    Array(3).fill("Recorded coin"),
  );
});
