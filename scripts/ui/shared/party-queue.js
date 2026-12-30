import {
  SharedStatus,
  SharedAction,
} from "../../domains/transactions/shared/shared-options-core.js";
import { paintSaving } from "./party-saving.js";
import {
  allLootChoices,
  currentLootAction,
  lootPool,
} from "../../domains/transactions/shared/loot/party-choices-core.js";
import { observe } from "../../infrastructure/foundry/client-messages.js";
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
    first.actorId === second.actorId &&
    (first.choices ?? [first]).some(
      (item) =>
        item.index !== undefined && item.index === second.index && item.copy === second.copy,
    )
  );
}

export function queueLoot(entry, type, fields) {
  entry.queue ??= [];
  if (sameCopy(entry.pending, fields) || entry.queue.some((row) => sameCopy(row, fields))) return;
  entry.queue.push({
    ...fields,
    type,
    actingFor: entry.view.actingFor,
    revision: entry.record.revision,
  });
  paintSaving(entry);
}

function stillNeeded(record, row) {
  if (row.changes) {
    const actor = record.shares.find((share) => share.actorId === row.actorId);

    return actor && row.changes.some((edit) => actor.amounts[edit.index] !== edit.amount);
  }
  if (!currentLootAction(record, row)) return false;
  if (row.type === SharedAction.ROLL_LOOT || row.choices) return true;

  const previous = lootPool(record, row).answers.find((answer) => answer.actorId === row.actorId);

  return previous?.amount !== row.amount;
}

export function nextEdit(entry, record, actions, accepted) {
  if (!entry.queue?.length) return false;
  if (!accepted || record.status !== SharedStatus.PENDING) {
    entry.queue = [];

    return false;
  }
  while (entry.queue.length) {
    const row = entry.queue.shift();

    if (!stillNeeded(record, row)) continue;
    entry.pending = null;
    entry.record = record;

    const { type = SharedAction.ADJUST, revision, ...fields } = row;

    observe(sendIntent(entry, record, actions, type, fields));

    return true;
  }

  return false;
}

export function lootAction(button, submit, record) {
  if (button.closest("[data-loot-item]") && button.ariaPressed === "true") return;

  const actorId = button.closest("[data-share-owner]").dataset.shareOwner;

  if (button.dataset.lootAll) {
    const choices = allLootChoices(record, actorId, button.dataset.lootAll === "need");

    if (choices.length) return submit(SharedAction.CHOOSE_LOOT, { actorId, choices });

    return;
  }

  const item = button.closest("[data-party-item]");
  const index = Number(item.dataset.partyItem);
  const copy = item.dataset.lootCopy ? Number(item.dataset.lootCopy) : undefined;
  const target = { index, actorId, ...(copy && { copy }) };

  if (button.hasAttribute("data-roll-loot"))
    return submit(SharedAction.ROLL_LOOT, { ...target, ticket: Number(button.dataset.rollLoot) });

  const input = item.querySelector("[data-loot-amount]");
  const pass = button.dataset.lootChoice === "pass";

  if (!pass && input && (!input.value || !input.reportValidity())) return input.focus();

  return submit(SharedAction.CHOOSE_LOOT, {
    ...target,
    amount: pass ? 0 : (input?.valueAsNumber ?? 1),
  });
}
