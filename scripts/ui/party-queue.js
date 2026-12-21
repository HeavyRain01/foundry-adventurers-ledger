import { currentLootAction, lootPool } from "../invoices/party-loot-core.js";
import { observe } from "./dialogs.js";
import { sendIntent } from "./party-submission.js";

// Keep the last absolute amount for each edited currency while a revision is in flight.
export function queueShare(entry, fields) {
  entry.queue ??= [];
  const actingFor = entry.view.actingFor;
  let row = entry.queue.find(
    (row) => row.changes && row.actorId === fields.actorId && row.actingFor === actingFor,
  );
  if (!row) {
    row = { actorId: fields.actorId, actingFor, changes: [] };
    entry.queue.push(row);
  }
  for (const change of fields.changes) {
    row.changes = row.changes.filter((item) => item.index !== change.index);
    row.changes.push(change);
  }
}

function sameCopy(first, second) {
  return (
    first.actorId === second.actorId && first.index === second.index && first.copy === second.copy
  );
}

export function queueLoot(entry, type, fields) {
  entry.queue ??= [];
  entry.queue = entry.queue.filter((row) => !sameCopy(row, fields));
  const replacing = sameCopy(entry.pending, fields);
  if (replacing && entry.pending.amount === fields.amount) return;
  entry.queue.push({
    ...fields,
    type,
    actingFor: entry.view.actingFor,
    revision: replacing ? entry.pending.revision + 1 : entry.record.revision,
  });
}

function stillNeeded(record, row) {
  if (row.changes) {
    const actor = record.shares.find((share) => share.actorId === row.actorId);
    return actor && row.changes.some((edit) => actor.amounts[edit.index] !== edit.amount);
  }
  if (!currentLootAction(record, row)) return false;
  if (row.type === "rollLoot") return true;
  const previous = lootPool(record, row).answers.find((answer) => answer.actorId === row.actorId);
  return previous?.amount !== row.amount;
}

export function nextEdit(entry, record, actions, accepted) {
  if (!entry.queue?.length) return false;
  if (!accepted || record.status !== "pending") {
    entry.queue = [];
    return false;
  }
  while (entry.queue.length) {
    const row = entry.queue.shift();
    if (!stillNeeded(record, row)) continue;
    entry.pending = null;
    entry.record = record;
    const { type = "adjust", revision, ...fields } = row;
    observe(sendIntent(entry, record, actions, type, fields));
    return true;
  }
  return false;
}

export function lootAction(button, submit) {
  const actorId = button.closest("[data-share-owner]").dataset.shareOwner;
  const item = button.closest("[data-party-item]");
  const index = Number(item.dataset.partyItem);
  const copy = item.dataset.lootCopy ? Number(item.dataset.lootCopy) : undefined;
  const target = { index, actorId, ...(copy && { copy }) };
  if (button.hasAttribute("data-roll-loot"))
    return submit("rollLoot", { ...target, ticket: Number(button.dataset.rollLoot) });
  const input = item.querySelector("[data-loot-amount]");
  const pass = button.dataset.lootChoice === "pass";
  if (!pass && input && (!input.value || !input.reportValidity())) return input.focus();
  return submit("chooseLoot", { ...target, amount: pass ? 0 : (input?.valueAsNumber ?? 1) });
}
