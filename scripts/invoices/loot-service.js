import { lootSelection } from "../core/loot.js";
import { MAX_REWARD_LINES, validRewardQuote } from "./reward-core.js";

async function rollItem(line, roll, resolveItem) {
  const selection = lootSelection(line);
  if (!selection) return null;
  const results = await roll(selection.lootTableUuid);
  if (results?.length !== 1) return null;
  const row = results[0];
  if (row?.type === "text" || !row?.documentUuid) return null;
  const item = await resolveItem(row.documentUuid, selection.amount);
  if (item?.documentType !== "Item") return null;
  return { ...item, secret: true, lootTableUuid: selection.lootTableUuid };
}

// Work on a recipient's copy. The batch or series keeps the unrolled quote.
export async function resolveInvoiceLoot(snapshot, roll, resolveItem) {
  if (!snapshot.rewards?.some((line) => line.kind === "loot")) return snapshot;
  if (snapshot.rewards.length > MAX_REWARD_LINES) return null;
  const rewards = [];
  for (const line of snapshot.rewards) {
    const reward = line.kind === "loot" ? await rollItem(line, roll, resolveItem) : line;
    if (!reward) return null;
    rewards.push(reward);
  }
  return validRewardQuote(rewards) ? { ...snapshot, rewards } : null;
}
