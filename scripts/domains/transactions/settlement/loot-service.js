import { lootSelection } from "../../../core/loot.js";
import { MAX_REWARD_LINES, validRewardQuote } from "./reward-core.js";

async function rollItems(line, roll, resolveItem, capacity) {
  const selection = lootSelection(line);

  if (!selection || (selection.pulls ?? 1) > capacity) return null;

  const items = [];

  for (let pull = 0; pull < (selection.pulls ?? 1); pull++) {
    const results = await roll(selection.lootTableUuid);

    if (!results?.length || items.length + results.length > capacity) return null;
    for (const row of results) {
      if (row?.type === "text" || !row?.documentUuid) return null;

      const item = await resolveItem(row.documentUuid, selection.amount);

      if (item?.documentType !== "Item") return null;
      items.push({ ...item, secret: true, lootTableUuid: selection.lootTableUuid });
    }
  }

  return items;
}

// Work on a recipient's copy. The batch or series keeps the unrolled quote.
export async function resolveInvoiceLoot(snapshot, roll, resolveItem) {
  if (!snapshot.rewards?.some((line) => line.kind === "loot")) return snapshot;

  const limit = MAX_REWARD_LINES - (snapshot.catalog?.rollPlan?.rewards?.length ?? 0);

  if (snapshot.rewards.length > limit) return null;

  const rewards = [];

  for (const [index, line] of snapshot.rewards.entries()) {
    if (line.kind !== "loot") {
      rewards.push(line);
      continue;
    }

    const capacity = limit - rewards.length - (snapshot.rewards.length - index - 1);
    const items = await rollItems(line, roll, resolveItem, capacity);

    if (!items) return null;
    rewards.push(...items.map((entry) => ({ ...entry, lootGroup: index })));
  }

  return validRewardQuote(rewards) ? { ...snapshot, rewards } : null;
}
