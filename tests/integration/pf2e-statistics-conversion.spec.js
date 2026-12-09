import { expect, test } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { seedStatistics } from "./helpers/statistics.js";
import { viewStatistics, chooseDisplay } from "./helpers/conversion.js";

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
  await expect(view.locator(".invoices-tender-totals")).toContainText("10.52");
  const platinum = await gm.evaluate(() => game.i18n.localize(CONFIG.PF2E.currencies.pp));
  await chooseDisplay(view, "Convert to " + platinum);
  await expect(view.locator(".invoices-tender-totals")).toContainText("≈1.05");
  await chooseDisplay(view, "Separate currencies");
  await expect(view.locator(".invoices-tender-totals li")).toHaveCount(3);
});
