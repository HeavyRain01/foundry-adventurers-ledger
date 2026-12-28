import { SharedStatus, SharedAction } from "./shared-options-core.js";
import { advanceSplit } from "./split/party-split-core.js";
import { sharedLines, supportedShared, validShare } from "./terms/shared-quote-core.js";
import { fullyAllocated, sharedStage } from "./split/shared-pending-core.js";
import { canChangeClaims, changeContest } from "./loot/shared-roll-core.js";

function changed(share, amounts) {
  return amounts.some((amount, index) => amount !== share.amounts[index]);
}

function updateShare(record, share, action) {
  const passing = action.type === "pass";
  const amounts = passing ? share.amounts.map(() => 0) : action.amounts;

  if (!validShare(sharedLines(record), amounts) || !canChangeClaims(record, share, amounts))
    return false;
  if (!changed(share, amounts) && (!passing || share.state === "passed")) return false;

  const index = record.contest?.index;

  if (index !== undefined && share.amounts[index] !== amounts[index]) delete record.contest;
  record.awards = record.awards.filter(
    (award) => award.actorId !== share.actorId || amounts[award.index] > 0,
  );
  share.amounts = [...amounts];
  share.state = passing ? "passed" : amounts.some(Boolean) ? "offered" : "unanswered";
  record.votes = [];

  return true;
}

function propose(record, { allocations }, authorId) {
  if (
    record.snapshot.approval !== "representatives" ||
    !record.snapshot.approvers.includes(authorId) ||
    !record.snapshot.lines.length ||
    !Array.isArray(allocations) ||
    allocations.length !== record.shares.length
  )
    return false;

  const required = [];
  const shares = [];

  for (const [index, share] of record.shares.entries()) {
    const offer = allocations[index];

    if (offer?.actorId !== share.actorId || !validShare(record.snapshot.lines, offer.amounts))
      return false;
    if (changed(share, offer.amounts)) required.push(share.actorId);
    shares.push({ ...share, amounts: [...offer.amounts] });
  }
  if (!required.length || !fullyAllocated({ ...record, shares })) return false;
  record.proposal = { authorId, shares, required };

  return true;
}

function answerProposal(record, action, access) {
  const { authorId, shares, required } = record.proposal;

  if (action.type === SharedAction.WITHDRAW_PROPOSAL && authorId === access.userId) {
    delete record.proposal;

    return true;
  }

  const offer = shares.find((share) => share.actorId === action.actorId);

  if (!offer || offer.recipientId !== access.userId || !required.includes(action.actorId))
    return false;
  if (action.type === SharedAction.DECLINE_PROPOSAL) {
    delete record.proposal;

    return true;
  }
  if (action.type !== SharedAction.ACCEPT_PROPOSAL || !access.canConfirm(offer, record.snapshot))
    return false;
  offer.state = offer.amounts.some(Boolean) ? "confirmed" : "passed";
  required.splice(required.indexOf(action.actorId), 1);
  if (!required.length) {
    record.shares = shares;
    record.votes = [];
    delete record.proposal;
  }

  return true;
}

function decide(record, type, access) {
  const { userId } = access;

  if (!record.snapshot.approvers.includes(userId)) return false;
  if (type === SharedAction.WITHDRAW_VOTE && record.votes.includes(userId)) {
    record.votes = record.votes.filter((voter) => voter !== userId);

    return true;
  }

  const stage = sharedStage(record);

  if (type === SharedAction.APPROVE && stage === "approval" && !record.votes.includes(userId)) {
    record.votes.push(userId);

    return true;
  }
  if (type !== SharedAction.FINALIZE || stage !== "finalize") return false;
  if (!record.shares.every((share) => access.ownsActor(share.recipientId, share.actorId)))
    return false;
  if (
    !record.shares.every(
      (share) => share.state === "passed" || access.canConfirm(share, record.snapshot),
    )
  )
    return false;
  record.status = SharedStatus.SETTLING;
  record.finalizedBy = userId;

  return true;
}

function applyAction(record, action, access) {
  if (record.proposal) return answerProposal(record, action, access);

  const { type, actorId } = action;

  if (type === "propose") return propose(record, action, access.userId);
  if ([SharedAction.APPROVE, SharedAction.WITHDRAW_VOTE, SharedAction.FINALIZE].includes(type))
    return decide(record, type, access);

  const share = record.shares.find((entry) => entry.actorId === actorId);

  if (!share || share.recipientId !== access.userId) return false;
  if (type === "offer" || type === "pass") return updateShare(record, share, action);
  if (type === "confirm") {
    if (share.state !== "offered" || record.contest || sharedStage(record) === "excess")
      return false;
    if (!access.canConfirm(share, record.snapshot)) return false;
    share.state = "confirmed";

    return true;
  }

  return changeContest(record, action, access.dice);
}

// Read the authoritative record and supply current permissions independently of player input.
// Persist the returned revision under the quote lock. Rejected actions leave the prior record intact.
export function advanceSharedQuote(record, action, access) {
  if (
    !supportedShared(record) ||
    record.status !== SharedStatus.PENDING ||
    record.id !== action?.quoteId ||
    record.revision !== action.revision
  )
    return null;
  if (record.version === 2) {
    const next = structuredClone(record);

    if (!advanceSplit(next, action, access)) return null;
    next.revision++;

    return next;
  }

  const owned = record.shares.filter((share) => share.recipientId === access.userId);

  if (!owned.length || !owned.every((share) => access.ownsActor(access.userId, share.actorId)))
    return null;

  const next = structuredClone(record);

  if (!applyAction(next, action, access)) return null;
  next.revision++;

  return next;
}
