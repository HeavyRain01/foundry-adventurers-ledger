import { SharedStatus, SharedAction } from "../shared-options-core.js";
import { reminderDetails } from "../../../notifications/reminder-core.js";
import { needsChoice, needsRoll } from "../loot/party-loot-core.js";
import { CREATED_EVENT, STATUS_HISTORY_VERSION } from "../../invoices/status-history-core.js";
import { sharedProgress } from "../terms/shared-quote-core.js";

import { splitProgress } from "./party-tip-core.js";

export function fullyAllocated(record) {
  return sharedProgress(record).every(({ remaining, excess }) => remaining === 0 && excess === 0);
}

export function remainingApprovers(record) {
  return record.snapshot.approvers.filter((recipientId) => !record.votes.includes(recipientId));
}

export function sharedStage(record) {
  if (record.status !== SharedStatus.PENDING) return record.status;
  if (record.loot?.some((pool) => pool.rolling)) return "rolling";
  if (record.loot?.some((pool) => pool.answers.length < record.shares.length)) return "choosing";
  if (record.proposal) return "proposal";
  if (record.contest) return record.contest.round > 1 ? SharedAction.REROLL : "consent";

  const progress = splitProgress(record);

  if (progress.some(({ excess }) => excess !== 0)) return "excess";

  // Every price must balance. Version 2 approvals also accept any unclaimed rewards.
  const required =
    record.version === 2 ? progress.slice(0, record.snapshot.lines.length) : progress;

  if (required.some(({ remaining }) => remaining !== 0)) return "contributions";
  if (
    record.version !== 2 &&
    record.shares.some((share) => !["confirmed", "passed"].includes(share.state))
  )
    return "contributions";

  return remainingApprovers(record).length ? "approval" : "finalize";
}

// A claim can cover the entire quantity while other Actors still owe a decision.
function unclaimed(pool, line, count) {
  if (pool.rolling || pool.answers.length < count) return false;

  const supply = pool.copy ? 1 : line.amount;

  return pool.answers.reduce((sum, answer) => sum + answer.amount, 0) < supply;
}

function rollCount(items, rolls, actorId) {
  // A tied copy still counts once, even when the Actor needs a reroll.
  const copies = new Set();

  for (const roll of rolls) {
    if (roll.scores.some((score) => score.actorId === actorId))
      copies.add(roll.index + ":" + (roll.copy ?? ""));
  }
  for (const { pool, copy } of items) {
    if (pool.rolling?.entries.some((entry) => entry.actorId === actorId))
      copies.add(pool.index + ":" + (copy ?? ""));
  }

  return copies.size;
}

// Large stacks reveal only a window of copies. Older stacks use one choice for the whole line.
function choiceTotal(lines) {
  let count = 0;

  for (const { pools, amount } of lines) {
    if (pools?.length) count += pools[0].copy ? amount : 1;
  }

  return count;
}

export function pendingLootActions(lines, actors, rolls = []) {
  const items = lines.flatMap((line) =>
    (line.pools ?? []).map((pool) => ({
      line,
      pool,
      copy: pool.copy ?? pool.rolling?.copy,
    })),
  );
  const open = items.filter(({ pool }) => !pool.closed);

  if (!open.length) return [];

  const total = choiceTotal(lines);
  const rows = [];

  for (const actor of actors) {
    const choose = open.filter(({ pool }) => !pool.rolling && needsChoice(pool, actor.actorId));
    const roll = open.filter(({ pool }) => needsRoll(pool, actor.actorId));

    if (choose.length) {
      const done = items.length - choose.length;

      rows.push({ actor, action: "choose", items: choose, done, total });
    }
    if (roll.length) {
      const count = rollCount(items, rolls, actor.actorId);

      rows.push({ actor, action: "roll", items: roll, done: count - roll.length, total: count });
    }
  }

  const available = open.filter(({ pool, line }) => unclaimed(pool, line, actors.length));

  if (available.length) rows.push({ action: "unclaimed", items: available });

  return rows;
}

function needsAction(record, stage, share, progress) {
  if (stage === "rolling" || stage === "choosing")
    return record.loot.some(
      (pool) => needsChoice(pool, share.actorId) || needsRoll(pool, share.actorId),
    );
  if (stage === "proposal") return record.proposal.required.includes(share.actorId);
  if (stage === "consent" || stage === SharedAction.REROLL) {
    const { contenders, consent } = record.contest;

    return (
      contenders.includes(share.actorId) &&
      (stage === SharedAction.REROLL || !consent.includes(share.actorId))
    );
  }
  if (stage === "excess") {
    return progress.some(({ excess }, index) => excess !== 0 && share.amounts[index] > 0);
  }

  return stage === "contributions" && !["confirmed", "passed"].includes(share.state);
}

// Resolve targets on the GM side. No private Actor resources enter a reminder.
export function reminderTargets(record) {
  const stage = sharedStage(record);

  if (record.autoBalance && (stage === "contributions" || stage === "excess")) return [];
  if (stage === "approval")
    return remainingApprovers(record).map((recipientId) => ({ recipientId, actorIds: [] }));

  const targets = new Map();
  const progress = stage === "excess" ? splitProgress(record) : null;

  for (const share of record.shares) {
    if (!needsAction(record, stage, share, progress)) continue;

    const { recipientId, actorId } = share;

    if (!targets.has(recipientId)) targets.set(recipientId, { recipientId, actorIds: [] });
    targets.get(recipientId).actorIds.push(actorId);
  }

  return [...targets.values()];
}

export function sharedReminder(record, request, access) {
  if (
    !access.isGM ||
    record.status !== SharedStatus.PENDING ||
    request.quoteId !== record.id ||
    request.revision !== record.revision
  )
    return null;

  const targets = reminderTargets(record);

  if (
    !targets.length ||
    !record.shares.every((share) => access.ownsActor(share.recipientId, share.actorId))
  )
    return null;

  return { quoteId: record.id, revision: record.revision, stage: sharedStage(record), targets };
}

export function reminderInvoice(record) {
  const events = [{ ...record.issue, type: CREATED_EVENT }];

  for (const approval of record.approvedAt ?? [])
    if (Number.isFinite(approval.timestamp)) events.push({ ...approval, type: "approved" });
  events.sort((first, second) => first.timestamp - second.timestamp);

  return {
    id: record.id,
    status: record.status,
    snapshot: record.snapshot,
    history: { version: STATUS_HISTORY_VERSION, events },
  };
}

export function sharedNotice(record, request, access, draft, clock) {
  const audience = sharedReminder(record, request, access);

  if (!audience || !draft) return null;

  const details = reminderDetails(reminderInvoice(record), draft, clock);

  if (!details?.description) return null;

  const { description: message, ...format } = details;

  return { ...audience, ...format, ...clock, userId: access.userId, message };
}

export function pendingSharedQuotes(records, userId) {
  const latest = new Map();

  for (const record of records) {
    if (!latest.has(record.id) || latest.get(record.id).revision < record.revision) {
      latest.set(record.id, record);
    }
  }

  return [...latest.values()].filter(
    (record) =>
      record.status === SharedStatus.PENDING &&
      record.shares.some((share) => share.recipientId === userId),
  );
}
