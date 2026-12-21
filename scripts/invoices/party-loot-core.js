import { isCoin, sharedLines } from "./shared-quote-core.js";
import { resolveCopy } from "./party-copy-core.js";

// Stack quantities can be as large as Number.MAX_SAFE_INTEGER. Keep a window of
// untouched copies and extend it on the first answer, without waiting for any roll.
const INITIAL_COPIES = 100;
function revealNext(record, index) {
  const total = sharedLines(record)[index].amount;
  if (total <= INITIAL_COPIES) return;
  const last = record.loot.findLast((pool) => pool.index === index);
  if (last.copy < total) record.loot.push({ index, copy: last.copy + 1, answers: [] });
}

export function prepareLoot(record) {
  if (record?.version !== 2) return record;
  const start = record.snapshot.lines.length;
  const items = sharedLines(record).flatMap((line, index) => {
    if (index < start || isCoin(line)) return [];
    if (line.amount === 1) return [{ index, answers: [] }];
    return Array.from({ length: Math.min(line.amount, INITIAL_COPIES) }, (unused, offset) => ({
      index,
      copy: offset + 1,
      answers: [],
    }));
  });
  if (items.length) record.loot = items;
  return record;
}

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

function answer(record, pool, action) {
  const { index, actorId, amount } = action;
  const supply = pool.copy ? 1 : sharedLines(record)[index].amount;
  if (!canChangeLoot(pool) || !Number.isSafeInteger(amount) || amount < 0 || amount > supply)
    return false;
  const previous = pool.answers.find((entry) => entry.actorId === actorId);
  if (previous?.amount === amount) return false;
  // An unrolled contest belongs to the old set of claimants. Retire its ticket.
  delete pool.rolling;
  if (pool.copy && !pool.resetRevision && !pool.answers.length) revealNext(record, index);
  if (previous) Object.assign(previous, { amount, revision: record.revision + 1 });
  else pool.answers.push({ actorId, amount, revision: record.revision + 1 });
  record.changedActor = actorId;
  if (pool.answers.length === record.shares.length) startRoll(record, pool, supply);
  return true;
}

function startRoll(record, pool, supply) {
  const total = pool.answers.reduce((sum, entry) => sum + BigInt(entry.amount), 0n);
  if (total > BigInt(supply)) {
    const entries = pool.answers.filter((entry) => entry.amount > 0).map((entry) => ({ ...entry }));
    pool.rolling = {
      entries,
      ...((pool.copy || supply > 1) && { copy: pool.copy ?? 1 }),
      ticket: record.revision + 1,
      round: 1,
      remaining: supply,
      winners: [],
    };
  }
}

// Single items and stack contests saved before per-copy rolling keep their original rules.
function rank(rolling) {
  const entries = rolling.entries.slice().sort((first, second) => second.score - first.score);
  while (entries.length && rolling.remaining) {
    const peers = entries.filter((entry) => entry.score === entries[0].score);
    const demand = peers.reduce((sum, row) => sum + BigInt(row.amount), 0n);
    if (peers.length > 1 && demand > BigInt(rolling.remaining)) return peers;
    for (const { actorId, amount } of peers) {
      const count = Math.min(amount, rolling.remaining);
      rolling.winners.push({ actorId, amount: count });
      rolling.remaining -= count;
    }
    entries.splice(0, peers.length);
  }
  return [];
}

function finishRankedRound(record, pool, scores) {
  const { rolling, index } = pool;
  const tied = rank(rolling);
  const awards = rolling.winners.map((row) => ({ ...row, index }));
  const winner = tied.length ? null : awards[0].actorId;
  record.rolls.push({
    index,
    round: rolling.round,
    scores,
    winner,
    awards,
    remaining: rolling.remaining,
  });
  if (tied.length) {
    rolling.round++;
    rolling.ticket = record.revision + 1;
    rolling.entries = tied.map(({ actorId, amount }) => ({ actorId, amount }));
  }
}

function finishRound(record, pool) {
  const { rolling, index } = pool;
  const scores = rolling.entries.map(({ actorId, score, proxy }) => ({
    actorId,
    score,
    ...(proxy && { proxy }),
  }));
  if (rolling.copy) resolveCopy(record, pool, scores);
  else finishRankedRound(record, pool, scores);
  if (rolling.remaining) return;
  const awards = rolling.winners.map((row) => ({ ...row, index }));
  if (pool.copy) {
    pool.winner = awards[0].actorId;
    record.awards.push({ ...awards[0], copy: pool.copy });
  } else {
    record.awards.push(...awards);
  }
  pool.closed = true;
  delete pool.rolling;
}

function scoreDie(record, pool, action, access) {
  const { rolling } = pool;
  if (!rolling || rolling.ticket !== action.ticket || !needsRoll(pool, action.actorId))
    return false;
  const score = access.die;
  if (!Number.isInteger(score) || score < 1 || score > 100) return false;
  const entry = rolling.entries.find((row) => row.actorId === action.actorId);
  entry.score = score;
  if (access.isGM) entry.proxy = access.userId;
  delete record.changedActor;
  if (rolling.entries.every((row) => row.score !== undefined)) finishRound(record, pool);
  return true;
}

// The snapshot and party table keep one line, even when several copies are in play.
export function updateShares(record, index) {
  const totals = new Map();
  for (const pool of record.loot) {
    if (pool.index !== index || pool.closed) continue;
    for (const { actorId, amount } of pool.answers)
      totals.set(actorId, (totals.get(actorId) ?? 0) + amount);
  }
  for (const award of record.awards) {
    if (award.index === index)
      totals.set(award.actorId, (totals.get(award.actorId) ?? 0) + award.amount);
  }
  for (const row of record.shares) {
    row.amounts[index] = totals.get(row.actorId) ?? 0;
    row.state = row.amounts.some(Boolean) ? "offered" : "passed";
  }
}

export function changeLoot(record, action, access) {
  const pool = lootPool(record, action);
  if (!pool) return false;
  if (action.type === "chooseLoot") {
    if (!answer(record, pool, action)) return false;
  } else if (action.type !== "rollLoot" || !scoreDie(record, pool, action, access)) return false;
  updateShares(record, pool.index);
  record.votes = [];
  record.proxies = [];
  if (access.isGM) record.adjustedBy = access.userId;
  else delete record.adjustedBy;
  return true;
}
// Votes stay revision-bound. Independent answers and dice may reach the GM together.
export function currentLootAction(record, action) {
  if (
    !record.loot ||
    record.status !== "pending" ||
    !Number.isSafeInteger(action.revision) ||
    action.revision < 0 ||
    action.revision > record.revision
  )
    return false;
  const pool = lootPool(record, action);
  if (!pool || pool.closed || action.revision < pool.resetRevision) return false;
  if (action.type === "rollLoot")
    return pool.rolling?.ticket === action.ticket && !!needsRoll(pool, action.actorId);
  if (action.type !== "chooseLoot" || !canChangeLoot(pool)) return false;
  const prior = pool.answers.find((row) => row.actorId === action.actorId);
  return !prior || prior.revision <= action.revision;
}
