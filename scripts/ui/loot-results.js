import { sharedLines } from "../invoices/shared-quote-core.js";
import { partialRound } from "../invoices/party-reset-core.js";
import { translate } from "./dialogs.js";

export function copyLabel(copy, total) {
  return copy && translate("Split.CopyNumber", { copy, total });
}

export function lootLabel(line, copy) {
  return copy ? line.label + " · " + copyLabel(copy, line.amount) : line.label;
}

export function uncontestedLabel(round, rows) {
  if (!round.uncontested) return;
  const { actorId, amount } = round.uncontested;
  const name = rows.find((row) => row.actorId === actorId).actorName;
  return translate("Split.Uncontested", { name, amount });
}

export function rollHistory(rolls, rows, snapshot) {
  const lines = sharedLines({ snapshot });
  return rolls.map((roll) => ({
    round: roll.round,
    label: lootLabel(lines[roll.index], roll.copy),
    tied: !roll.partial && roll.winner === null,
    uncontested: uncontestedLabel(roll, rows),
    scores: roll.scores.map((entry) => ({
      ...entry,
      name: rows.find((row) => row.actorId === entry.actorId).actorName,
      won: roll.awards
        ? roll.awards.some((row) => row.actorId === entry.actorId)
        : entry.actorId === roll.winner,
      amount: roll.awards?.find((row) => row.actorId === entry.actorId)?.amount,
    })),
  }));
}

export function liveRolls(record, rows, manager) {
  const { snapshot, loot, rolls } = record;
  if (!manager || record.status !== "pending" || !loot) return rollHistory(rolls, rows, snapshot);
  const lines = sharedLines(record);
  const active = [...rolls, ...loot.map(partialRound).filter(Boolean)];
  const display = rollHistory(active, rows, snapshot);
  // Only the latest round for a given set of answers gets a reset control.
  const pools = new Map(loot.map((pool) => [pool.index + ":" + (pool.copy ?? ""), pool]));
  for (let position = active.length - 1; position >= 0; position--) {
    const { index, copy } = active[position];
    const key = index + ":" + (copy ?? "");
    const pool = pools.get(key) ?? pools.get(index + ":");
    if (!pool) continue;
    const item = lootLabel(lines[index], pool.copy);
    display[position].reset = { index, copy: pool.copy, item };
    pools.delete(index + ":" + (pool.copy ?? ""));
  }
  return display;
}
