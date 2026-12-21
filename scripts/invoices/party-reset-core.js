import { lootPool, updateShares } from "./party-loot-core.js";

// A partial round has no result yet. Keep only the dice already submitted.
export function partialRound({ index, rolling }) {
  if (!rolling) return;
  const scores = rolling.entries
    .filter((entry) => entry.score !== undefined)
    .map(({ actorId, score, proxy }) => ({ actorId, score, ...(proxy && { proxy }) }));
  if (!scores.length) return;
  return { index, copy: rolling.copy, round: rolling.round, scores, partial: true };
}

// Older saves distributed the whole stack from one set of answers.
function belongsToPool(pool, row) {
  return row.index === pool.index && (!pool.copy || row.copy === pool.copy);
}

export function resetLoot(record, action, access) {
  if (access.isGM !== true || !access.userId || action.actingFor != null) return false;
  const pool = lootPool(record, action);
  if (!pool || record.status !== "pending" || record.version !== 2) return false;
  const matches = (row) => belongsToPool(pool, row);
  const rolls = record.rolls.filter(matches);
  const partial = partialRound(pool);
  if (partial) rolls.push(partial);
  if (!rolls.length) return false;
  const revision = record.revision + 1;
  const { index, copy } = pool;
  const { userId, userName } = access;
  (record.lootResets ??= []).push({ index, copy, revision, userId, userName, rolls });
  record.rolls = record.rolls.filter((row) => !matches(row));
  record.awards = record.awards.filter((row) => !matches(row));
  pool.answers = [];
  pool.resetRevision = revision;
  delete pool.closed;
  delete pool.winner;
  delete pool.rolling;
  updateShares(record, index);
  delete record.changedActor;
  delete record.adjustedBy;
  record.votes = [];
  record.proxies = [];
  record.approvedAt = [];
  return true;
}
