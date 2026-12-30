import { sharedLines } from "../../domains/transactions/shared/terms/shared-quote-core.js";
import { pendingLootActions } from "../../domains/transactions/shared/split/shared-pending-core.js";
import { partialRound } from "../../domains/transactions/shared/split/party-reset-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

export function lootLabel(line, copy) {
  if (!copy) return line.label;

  return line.label + " · " + translate("Split.CopyNumber", { copy, total: line.amount });
}

export function compactLootLabel({ label }, copy) {
  return copy ? label + " " + copy : label;
}

function playerLabel(actor, actors) {
  const multiple = actors.some(
    (other) => other !== actor && other.recipientId === actor.recipientId,
  );

  return multiple ? actor.name + " (" + actor.actorName + ")" : actor.name;
}

function itemSummary(items, remaining = items.length) {
  const names = items
    .slice(0, 2)
    .map(({ line, copy }) => compactLootLabel(line, copy))
    .join(", ");

  return remaining > 2
    ? translate("Split.MoreItems", { items: names, count: remaining - 2 })
    : names;
}

function progress({ done, total }) {
  return done + "/" + total;
}

function personalHint(row, action) {
  const untouched = row.action === "choose" && row.done === 0;
  const summary = untouched
    ? translate("Split.NoChoices")
    : itemSummary(row.items, row.total - row.done);

  return {
    actorId: row.actor.actorId,
    player: row.actor.actorName,
    action,
    items: summary + " · " + progress(row),
  };
}

export function pendingLoot(lines, actors, rolls) {
  const rows = pendingLootActions(lines, actors, rolls);

  if (!rows.length) return [];

  const actions = {
    choose: translate("Split.Request") + " / " + translate("Split.Pass"),
    roll: translate("Split.RollDie"),
  };
  const owned = actors.some((actor) => actor.own);
  const hints = rows
    .filter((row) => row.actor?.own)
    .map((row) => personalHint(row, actions[row.action]));

  for (const [key, action] of Object.entries(actions)) {
    const others = rows.filter((row) => row.action === key && !row.actor.own);

    if (!others.length) continue;
    hints.push({
      player: translate(owned ? "Split.Others" : "Split.Players"),
      action,
      items: others.map((row) => playerLabel(row.actor, actors) + " " + progress(row)).join(" · "),
    });
  }

  const unclaimed = rows.find((row) => row.action === "unclaimed");

  if (unclaimed)
    hints.push({
      action: translate("Split.Unclaimed"),
      items: owned ? itemSummary(unclaimed.items) : String(unclaimed.items.length),
    });

  return hints;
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
    label: compactLootLabel(lines[roll.index], roll.copy),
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
