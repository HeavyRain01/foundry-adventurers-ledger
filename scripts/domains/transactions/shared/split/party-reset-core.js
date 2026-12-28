import { SharedStatus } from "../shared-options-core.js";
import { fundPrices } from "./party-funding-core.js";
import { sharedLines, validShare } from "../terms/shared-quote-core.js";
import { isCoin } from "../../../currencies/tenders/tender-core.js";
import { balancedAmounts } from "../terms/party-balance-core.js";
import { amountUnits } from "../../../../core/amount.js";
import { lootPool, updateShares } from "../loot/party-loot-core.js";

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

  if (!pool || record.status !== SharedStatus.PENDING || record.version !== 2) return false;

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

export function rememberBalance(record) {
  if (
    record?.version !== 2 ||
    record.status !== SharedStatus.PENDING ||
    !sharedLines(record).some(isCoin)
  )
    return record;
  record.initialBalance = record.shares.map(({ actorId, amounts, fixed }) => ({
    actorId,
    amounts: [...amounts],
    fixed: [...(fixed ?? [])],
  }));

  return record;
}

function restoreBalance(record, lines) {
  const saved = new Map(record.initialBalance.map((row) => [row.actorId, row]));

  for (const row of record.shares) {
    const start = saved.get(row.actorId);

    if (!start || !validShare(lines, start.amounts)) return false;
    row.amounts = row.amounts.map((amount, index) =>
      isCoin(lines[index]) ? start.amounts[index] : amount,
    );
    row.fixed = [...start.fixed];
  }

  return true;
}

function rebuildBalance(record, lines, wallet) {
  for (const row of record.shares) row.fixed = [];
  for (const [index, line] of lines.entries()) {
    if (!isCoin(line)) continue;

    const total = BigInt(amountUnits(line.amount, line.precision));
    const amounts = balancedAmounts(
      line,
      total,
      record.shares.map(() => total),
    );

    if (amounts.includes(null)) return false;
    for (const [rank, row] of record.shares.entries()) row.amounts[index] = amounts[rank];
  }

  return !!rememberBalance(fundPrices(record, wallet));
}

function canManageBalance(record, action, access) {
  return (
    access.isGM === true &&
    !!access.userId &&
    action.actingFor == null &&
    record.status === SharedStatus.PENDING &&
    record.version === 2 &&
    sharedLines(record).some(isCoin)
  );
}

export function setAutoBalance(record, action, access) {
  if (!canManageBalance(record, action, access)) return false;
  if (typeof action.enabled !== "boolean" || action.enabled === !!record.autoBalance) return false;
  // Changing who can edit does not change the proposal or invalidate a vote.
  record.autoBalance = action.enabled;
  record.balanceRevision = record.revision + 1;
  for (const row of record.shares) row.fixed = [];

  return true;
}

export function resetBalance(record, action, access) {
  if (!canManageBalance(record, action, access)) return false;

  const lines = sharedLines(record);
  const restored = record.initialBalance
    ? restoreBalance(record, lines)
    : rebuildBalance(record, lines, access.paymentState);

  if (!restored) return false;
  for (const row of record.shares) row.state = row.amounts.some(Boolean) ? "offered" : "passed";
  record.votes = [];
  record.proxies = [];
  record.approvedAt = [];
  delete record.changedActor;
  delete record.adjustedBy;
  record.balanceRevision = record.revision + 1;

  return true;
}
