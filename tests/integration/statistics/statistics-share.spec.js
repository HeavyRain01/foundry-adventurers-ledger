import { viewStatistics } from "../helpers/conversion.js";
import { seedActor } from "../helpers/invoice.js";
import {
  captureStatistics,
  openStatisticsPlayer,
  recordsFor,
  seedStatistics,
} from "../helpers/statistics.js";
import { expect, test } from "../helpers/world.js";

function records(seed, actorName) {
  const source = recordsFor(seed, 0);
  return [
    [0, 36, 40, true, 8],
    [1, 4, 4, true, 2],
    [1, 20, 24, false, 2],
    [2, 16, 20, true, 2],
    [3, 8, 8, false, 2],
  ].map(([index, charge, reward, atInn, seals]) => {
    const snapshot = structuredClone(source[index].snapshot);
    snapshot.actorName = actorName;
    snapshot.lines[0].amount = charge;
    snapshot.lines[1].amount = seals;
    snapshot.rewards[0].amount = reward;
    snapshot.catalog = atInn ? { place: { id: "inn", name: "Silver Stag" } } : {};
    return {
      snapshot,
      payments: [{ day: index, amounts: snapshot.lines.map((line) => line.amount) }],
    };
  });
}

async function checkShare(view, actorId, player, info) {
  const pie = view.getByRole("combobox", { name: "Group by (pie chart)" });
  const ranked = view.locator('[data-stat="group"]');
  const legend = view.locator(".invoices-statistics-share li strong");
  await expect(pie).toHaveValue("category");
  await ranked.selectOption(player ? "place" : "category");
  await pie.selectOption("actor");
  await expect(pie).toBeFocused();
  const share = player ? "96 Gold · 50%" : "84 Gold · 50%";
  await expect(legend).toHaveText([share, share]);
  await captureStatistics(view, info.outputPath(player ? "actor-412.png" : "actor-828.png"));
  await view.locator('[data-stat="actor"]').selectOption(actorId);
  await expect(pie).toHaveValue("category");
  await expect(pie.locator('option[value="actor"]')).toHaveCount(0);
  await expect(ranked).toHaveValue(player ? "place" : "category");
  await expect(legend.first()).toHaveText(player ? "40 Gold · 41.67%" : "36 Gold · 42.86%");
  await captureStatistics(view, info.outputPath(player ? "fallback-412.png" : "fallback-828.png"));
  await pie.selectOption("place");
  await ranked.selectOption("place");
  await expect(view.locator(".invoices-payment-breakdown li strong")).toHaveText(
    player ? ["64", "32"] : ["56", "28"],
  );
  await expect(legend.first()).toHaveText(player ? "64 Gold · 66.67%" : "56 Gold · 66.67%");
}

test("10.7d charts group independently and recover when Actor scope fixes the pie", async ({
  world,
}, info) => {
  const player = await openStatisticsPlayer(world.gm, world.open);
  const mira = await seedActor(world.gm);
  const jules = await seedActor(world.gm);
  await world.gm.evaluate(seedStatistics, [...records(mira, "Mira"), ...records(jules, "Jules")]);
  const gmView = await viewStatistics(world.gm, 828);
  await gmView.locator("[data-tender-toggle]").click();
  await gmView.getByRole("button", { name: "Gold", exact: true }).click();
  await checkShare(gmView, mira.actorId, false, info);
  const playerView = await viewStatistics(player, 412);
  await playerView.getByLabel("Rewards", { exact: true }).check();
  await checkShare(playerView, mira.actorId, true, info);
});
