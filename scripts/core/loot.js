import { validAmount } from "./amount.js";

export function lootSelection(selection) {
  const { lootTableUuid, amount, tenderId, uuid, itemInput, expression, parameter } = selection;
  if (tenderId || uuid || itemInput || expression || parameter || !validAmount(amount)) return null;
  if (typeof lootTableUuid !== "string" || lootTableUuid.length > 250) return null;
  if (!/^(?:Compendium\.[\w-]+\.[\w-]+\.)?RollTable\.[\w-]+$/.test(lootTableUuid)) return null;
  return { kind: "loot", lootTableUuid, amount: Number(amount), secret: true };
}
