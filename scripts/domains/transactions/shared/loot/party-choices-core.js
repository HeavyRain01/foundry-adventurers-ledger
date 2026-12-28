import { SharedStatus, SharedAction } from "../shared-options-core.js";
import { sharedLines } from "../terms/shared-quote-core.js";

export function lootPool(record, { index, copy }) {
  return record.loot?.find((row) => row.index === index && row.copy === copy);
}

export function needsChoice(pool, actorId) {
  return !pool.answers.some((answer) => answer.actorId === actorId);
}

export function needsRoll(pool, actorId) {
  return pool.rolling?.entries.some(
    (entry) => entry.actorId === actorId && entry.score === undefined,
  );
}

export function canChangeLoot({ closed, rolling }) {
  return (
    !closed &&
    (!rolling ||
      (rolling.round === 1 &&
        !rolling.winners.length &&
        rolling.entries.every((entry) => entry.score === undefined)))
  );
}

// Freeze the visible targets when the player clicks. An answer can reveal more copies.
export function allLootChoices(record, actorId, need) {
  const lines = sharedLines(record);

  return (record.loot ?? []).flatMap((pool) => {
    if (!canChangeLoot(pool)) return [];

    const { index, copy } = pool;
    const amount = need ? (copy ? 1 : lines[index].amount) : 0;

    if (pool.answers.some((row) => row.actorId === actorId && row.amount === amount)) return [];

    return [{ index, ...(copy && { copy }), amount }];
  });
}

function choiceKey(choice) {
  if (!Number.isInteger(choice?.index)) return null;
  if (choice.copy !== undefined && !Number.isInteger(choice.copy)) return null;

  return choice.index + ":" + (choice.copy ?? "");
}

// Resolve the complete set before recording any answers, including for large stacks.
export function choiceTargets(record, action) {
  if (!record.loot) return [];
  if (action.choices === undefined) {
    const pool = lootPool(record, action);

    return pool ? [{ pool, amount: action.amount }] : [];
  }

  const { choices } = action;

  if (
    action.type !== SharedAction.CHOOSE_LOOT ||
    !Array.isArray(choices) ||
    !choices.length ||
    choices.length > record.loot.length
  )
    return [];

  const available = new Map(record.loot.map((pool) => [choiceKey(pool), pool]));
  const targets = [];

  for (const choice of choices) {
    const poolKey = choiceKey(choice);
    const pool = available.get(poolKey);

    if (!pool) return [];
    available.delete(poolKey);
    targets.push({ pool, amount: choice.amount });
  }

  return targets;
}

// Votes stay revision-bound. Independent answers and dice may reach the GM together.
export function currentLootAction(record, action) {
  if (
    !record.loot ||
    record.status !== SharedStatus.PENDING ||
    !Number.isSafeInteger(action.revision) ||
    action.revision < 0 ||
    action.revision > record.revision
  )
    return false;
  if (![SharedAction.CHOOSE_LOOT, SharedAction.ROLL_LOOT].includes(action.type)) return false;

  const targets = choiceTargets(record, action);

  return targets.length > 0 && targets.every(({ pool }) => currentChoice(pool, action));
}

function currentChoice(pool, action) {
  if (pool.closed || action.revision < pool.resetRevision) return false;
  if (action.type === SharedAction.ROLL_LOOT)
    return pool.rolling?.ticket === action.ticket && !!needsRoll(pool, action.actorId);
  if (!canChangeLoot(pool)) return false;

  const prior = pool.answers.find((row) => row.actorId === action.actorId);

  return !prior || prior.revision <= action.revision;
}
