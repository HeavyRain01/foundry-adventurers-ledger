import { SharedStatus, SharedAction } from "../shared-options-core.js";
import { allocatedPrice, canPay, paymentIntent } from "../../../currencies/wallets/wallet-core.js";
import { paymentMix } from "../../../currencies/conversion/exchange-core.js";
import { changeLoot } from "../loot/party-loot-core.js";
import { resetBalance, resetLoot, setAutoBalance } from "./party-reset-core.js";
import { sharedLines, validShare } from "../terms/shared-quote-core.js";
import { isCoin } from "../../../currencies/tenders/tender-core.js";
import { canChangeClaims, changeContest } from "../loot/shared-roll-core.js";
import { sharedStage } from "./shared-pending-core.js";
import { distribute, priceLimits } from "./party-funding-core.js";

import { partyTip, consentedTip } from "./party-tip-core.js";

export function actingFor(action, access) {
  return access.isGM ? action.actingFor : access.userId;
}

function applyEdits(record, row, changes, limits) {
  const lines = sharedLines(record);
  const amounts = row.amounts.slice();
  const indices = new Set();

  for (const edit of changes) {
    if (!Number.isInteger(edit?.index) || !lines[edit.index] || indices.has(edit.index))
      return false;
    indices.add(edit.index);
    amounts[edit.index] = edit.amount;
  }
  if (!validShare(lines, amounts) || !canChangeClaims(record, row, amounts)) return false;

  const changed = [...indices].filter((index) => row.amounts[index] !== amounts[index]);

  if (!changed.length) return false;
  row.amounts = amounts;
  if (changed.includes(record.contest?.index)) delete record.contest;
  if (record.autoBalance) {
    const coins = changed.filter((index) => isCoin(lines[index]));

    row.fixed = [...new Set([...(row.fixed ?? []), ...coins])];
    for (const index of coins) {
      if (!distribute(record.shares, row.recipientId, index, lines[index], limits)) return false;
    }
  }
  record.awards = record.awards.filter(
    (award) => award.actorId !== row.actorId || amounts[award.index] > 0,
  );

  return true;
}

// The same calculation previews local drafts and rebuilds the amounts under the GM lock.
export function previewSplit(record, actorId, changes, paymentState) {
  if (!Array.isArray(changes) || changes.length > sharedLines(record).length) return null;

  const next = structuredClone(record);
  const row = next.shares.find((share) => share.actorId === actorId);
  const limits = record.autoBalance ? priceLimits(record, paymentState) : undefined;

  if (!row || !applyEdits(next, row, changes, limits)) return null;
  for (const share of next.shares) share.state = share.amounts.some(Boolean) ? "offered" : "passed";
  next.changedActor = actorId;
  delete next.tenders;
  next.votes = [];
  next.approvedAt = [];
  next.proxies = [];

  return next;
}

function confirmTender(record, share, action, access) {
  const exchange = record.snapshot.exchange;

  if (!exchange) return true;

  const state = access.paymentState(share.actorId);
  const lines = allocatedPrice(record.snapshot, share);
  const intent = action.tenders?.[share.actorId];

  if (!canPay(state, lines, exchange, intent)) return false;

  const selected = paymentIntent(paymentMix(exchange, lines, state, intent?.only), intent?.only);

  if (selected) (record.tenders ??= {})[share.actorId] = selected;
  else if (record.tenders) delete record.tenders[share.actorId];

  return true;
}

function vote(record, action, access) {
  const proxy = [SharedAction.APPROVE_FOR, SharedAction.WITHDRAW_FOR].includes(action.type);

  if (proxy && (!access.isGM || partyTip(record))) return false;

  const voter = proxy ? action.recipientId : access.userId;

  if (!record.snapshot.approvers.includes(voter)) return false;

  const own = record.shares.filter((share) => share.recipientId === voter);

  if (!own.length || !own.every((share) => access.ownsActor(voter, share.actorId))) return false;
  if ([SharedAction.WITHDRAW_VOTE, SharedAction.WITHDRAW_FOR].includes(action.type)) {
    if (
      !record.votes.includes(voter) ||
      (proxy && !record.proxies?.some((proxy) => proxy.recipientId === voter))
    )
      return false;
    record.votes = record.votes.filter((playerId) => playerId !== voter);
    if (record.tenders) for (const share of own) delete record.tenders[share.actorId];
    record.proxies = (record.proxies ?? []).filter((proxy) => proxy.recipientId !== voter);

    return true;
  }
  if (record.votes.includes(voter) || sharedStage(record) !== "approval") return false;
  if (!own.every((share) => access.canConfirm(share, record.snapshot))) return false;
  if (!own.every((share) => confirmTender(record, share, action, access))) return false;
  if (proxy) (record.proxies ??= []).push({ recipientId: voter, gmId: access.userId });
  record.votes.push(voter);

  return true;
}

export function beginSplitSettlement(record, access) {
  if (sharedStage(record) !== "finalize") return false;
  if (!access.isGM && !record.votes.includes(access.userId)) return false;
  if (
    !record.shares.every(
      (share) =>
        access.ownsActor(share.recipientId, share.actorId) &&
        access.canConfirm(share, record.snapshot),
    )
  )
    return false;
  if (!consentedTip(record)) return false;
  record.status = SharedStatus.SETTLING;
  record.finalizedBy = access.userId;

  return true;
}

function changedAmounts(share, updated) {
  // A shortage on another line must not prevent incremental repairs or reward edits.
  return updated.amounts.map((amount, index) => (amount === share.amounts[index] ? 0 : amount));
}

function edit(record, action, access) {
  const share = record.shares.find((share) => share.actorId === action.actorId);
  const owner = actingFor(action, access);

  if (!share || share.recipientId !== owner || (!access.isGM && record.votes.includes(owner)))
    return false;
  if (!access.ownsActor(owner, share.actorId)) return false;
  if (action.type !== SharedAction.ADJUST)
    return record.loot
      ? changeLoot(record, action, access)
      : changeContest(record, action, access.dice);
  if (record.autoBalance && !access.isGM) return false;
  if (
    record.loot &&
    (!Array.isArray(action.changes) ||
      action.changes.some((change) => record.loot.some((pool) => pool.index === change?.index)))
  )
    return false;

  const next = previewSplit(record, action.actorId, action.changes, access.paymentState);

  if (!next) return false;

  const updated = next.shares.find((row) => row.actorId === action.actorId);
  const amounts = changedAmounts(share, updated);

  if (!access.canConfirm({ ...updated, amounts }, next.snapshot)) return false;
  if (!next.contest) delete record.contest;
  delete record.tenders;
  Object.assign(record, next);
  if (access.isGM) record.adjustedBy = access.userId;
  else delete record.adjustedBy;

  return true;
}

export function advanceSplit(record, action, access) {
  if (action.type === SharedAction.SET_AUTO_BALANCE) return setAutoBalance(record, action, access);
  if (action.type === SharedAction.RESET_BALANCE) return resetBalance(record, action, access);
  if (action.type === SharedAction.RESET_LOOT) return resetLoot(record, action, access);
  if (action.type === SharedAction.FINALIZE) return beginSplitSettlement(record, access);
  if (
    [
      SharedAction.APPROVE,
      SharedAction.WITHDRAW_VOTE,
      SharedAction.APPROVE_FOR,
      SharedAction.WITHDRAW_FOR,
    ].includes(action.type)
  )
    return vote(record, action, access);

  return edit(record, action, access);
}
