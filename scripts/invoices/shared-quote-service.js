import { prepareLoot, currentLootAction } from "./party-loot-core.js";
import { fundPrices } from "./party-funding-core.js";
import { actingFor } from "./party-split-core.js";
import { rememberBalance } from "./party-reset-core.js";
import { initialOffers } from "./party-start-core.js";
import { advanceSharedSchedule, scheduleSharedQuote } from "./shared-delivery-core.js";
import { advanceSharedQuote } from "./shared-negotiation-core.js";
import { createSharedQuote, supportedShared } from "./shared-quote-core.js";
import { sharedStage } from "./shared-pending-core.js";
import {
  canFundShare,
  planSharedSettlement,
  planApprovedSplit,
  settlementTerms,
} from "./shared-settlement-core.js";

function eligible(record, access) {
  return record.shares.every((share) => access.ownsActor(share.recipientId, share.actorId));
}

function rollDue(record, action, access) {
  const { contest } = record;
  if (!contest || contest.index !== action.index || !contest.contenders.includes(action.actorId))
    return false;
  const share = record.shares.find((entry) => entry.actorId === action.actorId);
  if (
    share.recipientId !== (record.version === 2 ? actingFor(action, access) : access.userId) ||
    !eligible(record, access)
  )
    return false;
  if (contest.round > 1) return action.type === "reroll";
  return (
    action.type === "agreeRoll" &&
    !contest.consent.includes(action.actorId) &&
    contest.consent.length + 1 === contest.contenders.length
  );
}

async function prepareChange(repository, record, action, authorId, die) {
  let access = repository.access(authorId);
  if (record.status !== "pending") {
    const due = advanceSharedSchedule(record, action, access);
    return {
      record:
        due?.status === "pending" ? rememberBalance(fundPrices(due, access.paymentState)) : due,
    };
  }
  let dice;
  if (rollDue(record, action, access)) {
    dice = await repository.rollD100(record.contest.contenders.length);
    access = repository.access(authorId);
    if (!repository.isAuthority() || !eligible(record, access)) return null;
  }
  const context = {
    ...access,
    userId: authorId,
    die,
    dice: dice?.map((roll) => roll.total ?? roll),
    canConfirm: (share, snapshot) =>
      canFundShare(share, snapshot, access.paymentState(share.actorId)),
  };
  return prepareResponse(record, action, context, dice);
}

function prepareResponse(record, action, context, dice) {
  if (action.type === "finalize") {
    if (!context.sourcesAvailable(settlementTerms(record))) return null;
    return planSharedSettlement(record, action, context);
  }
  const next = advanceSharedQuote(record, action, context);
  if (
    next?.version === 2 &&
    ["approve", "approveFor"].includes(action.type) &&
    sharedStage(next) === "finalize"
  )
    return planApprovedSplit(next, context);
  return { record: next, dice };
}

// The repository must compare revisions and keep any private write plans GM-only.
// A null expected revision means create only. No inventories are mutated here.
async function commit(repository, prior, change) {
  const record = change?.record;
  if (!record || !repository.isAuthority()) return null;
  if (!(await repository.saveShared(record, prior?.revision ?? null, change.plans))) return null;
  const reset = record.lootResets?.at(-1);
  if (prior && reset?.revision === record.revision) await repository.postLootReset?.(record, reset);
  if (prior && record.rolls.length > prior.rolls.length)
    await repository.postRoll?.(record, change.dice ?? []);
  return { id: record.id, revision: record.revision, status: record.status };
}

async function underLock(repository, quoteId, task) {
  if (!repository.isAuthority() || typeof quoteId !== "string" || !quoteId.trim()) return null;
  let outcome = null;
  await repository.withIssuanceLock("shared:" + quoteId, async () => {
    const current = await repository.readShared(quoteId);
    if (repository.isAuthority()) outcome = await task(current);
  });
  return outcome;
}

function currentRevision(current, action) {
  return (
    supportedShared(current) &&
    current.id === action.quoteId &&
    current.revision === action.revision
  );
}

export function createSharedQuoteService(repository) {
  function issue(prepared, authorId, timer) {
    const group = structuredClone(prepared);
    const delivery = structuredClone(timer);
    return underLock(repository, group.id, async (current) => {
      const access = repository.access(authorId);
      if (current || !access.isGM) return null;
      const record =
        delivery === undefined
          ? createSharedQuote(group, access.paymentState)
          : scheduleSharedQuote(group, delivery, access);
      if (!record || !eligible(record, access) || !access.sourcesAvailable(record.snapshot))
        return null;
      prepareLoot(record);
      if (!initialOffers(record, group.offers) || !fundPrices(record, access.paymentState))
        return null;
      return commit(repository, null, { record: rememberBalance(record) });
    });
  }

  return {
    issue,
    submit: (request, authorId, die) => submitShared(repository, request, authorId, die),
  };
}
function submitShared(repository, request, authorId, die) {
  const action = structuredClone(request);
  return underLock(repository, action?.quoteId, async (current) => {
    if (
      supportedShared(current) &&
      current.id === action.quoteId &&
      currentLootAction(current, action)
    )
      action.revision = current.revision;
    if (!currentRevision(current, action)) return null;
    const change = await prepareChange(repository, current, action, authorId, die);
    return commitResponse(repository, current, change, action, authorId);
  });
}
// Consume a rejected request at the observed revision as well. A reconnect
// must never turn a previously refused payment into a fresh authorization.
async function commitResponse(repository, current, change, action, authorId) {
  acknowledgeGM(repository, current, change, action, authorId);

  if (
    current.status !== "pending" ||
    !current.shares.some((row) => row.recipientId === authorId) ||
    !/^\w{16}$/.test(action.requestId ?? "")
  )
    return commit(repository, current, change);
  if (change?.record) {
    change.record.responseId = action.requestId;
    delete change.record.rejected;
    const accepted = await commit(repository, current, change);
    if (accepted) return accepted;
  }
  const rejected = {
    ...current,
    revision: current.revision + 1,
    responseId: action.requestId,
    rejected: true,
  };
  if (repository.isAuthority()) await repository.saveShared(rejected, current.revision);
  return null;
}
function acknowledgeGM(repository, current, change, action, authorId) {
  if (
    change?.record &&
    current.version === 2 &&
    action.requestId &&
    repository.access(authorId).isGM
  ) {
    change.record.responseId = action.requestId;
    delete change.record.rejected;
  }
}
