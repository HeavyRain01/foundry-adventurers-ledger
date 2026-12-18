import { validAmount } from "./amount.js";

export const MAX_REWARD_LINES = 24;

// Include direct rewards only when the same Item also appears in the visible rolls.
export function rolledItemSources(lines) {
  return new Set(
    lines
      .filter((line) => line.lootTableUuid && line.documentType === "Item" && line.sourceId)
      .map((line) => line.sourceId),
  );
}

export function lootSelection(selection) {
  const { pulls = 1 } = selection;
  if (!validAmount(pulls) || Number(pulls) > MAX_REWARD_LINES) return null;
  const { lootTableUuid, amount, tenderId, uuid, itemInput, expression, parameter } = selection;
  if (tenderId || uuid || itemInput || expression || parameter || !validAmount(amount)) return null;
  if (typeof lootTableUuid !== "string" || lootTableUuid.length > 250) return null;
  if (!/^(?:Compendium\.[\w-]+\.[\w-]+\.)?RollTable\.[\w-]+$/.test(lootTableUuid)) return null;
  return {
    kind: "loot",
    lootTableUuid,
    ...(Number(pulls) > 1 && { pulls: Number(pulls) }),
    amount: Number(amount),
    secret: true,
  };
}
