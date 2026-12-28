import { SCHEDULE_MODE } from "../domains/scheduling/schedule-options-core.js";
import { createSharedQuote, supportedShared } from "./shared-quote-core.js";

function futureOnce(timer, clock) {
  return (
    timer?.preset === SCHEDULE_MODE.ONCE &&
    timer.rule?.kind === SCHEDULE_MODE.ONCE &&
    timer.final == null &&
    timer.second == null &&
    typeof timer.key === "string" &&
    timer.key.length > 0 &&
    timer.key === clock.key &&
    Number.isFinite(clock.now) &&
    Number.isFinite(timer.due) &&
    timer.due > clock.now
  );
}

// Use a single record ID across schedule, negotiation and settlement. No fan-out by recipient.
export function scheduleSharedQuote(group, timer, clock) {
  if (!clock.isGM || !futureOnce(timer, clock)) return null;

  const record = createSharedQuote(group, clock.paymentState);

  if (!record) return null;

  return { ...record, status: "scheduled", timer: structuredClone(timer) };
}

function canIssue(record, access) {
  return (
    record.timer.key === access.key &&
    access.sourcesAvailable(record.snapshot) &&
    record.shares.every((share) => access.ownsActor(share.recipientId, share.actorId)) &&
    record.snapshot.approvers.every((userId) =>
      record.shares.some((share) => share.recipientId === userId),
    )
  );
}

export function advanceSharedSchedule(record, action, access) {
  if (
    !access.isGM ||
    !supportedShared(record) ||
    !["scheduled", "paused"].includes(record.status) ||
    record.id !== action?.quoteId ||
    record.revision !== action.revision
  )
    return null;

  const revision = record.revision + 1;

  if (action.type === "cancel") return { ...record, revision, status: "cancelled" };
  if (action.type === "reschedule") {
    if (!futureOnce(action.timer, access)) return null;

    const { rollFailed, ...scheduled } = record;

    return { ...scheduled, revision, status: "scheduled", timer: structuredClone(action.timer) };
  }
  if (!Number.isFinite(access.now)) return null;
  if (action.type === "checkClock" && record.status === "paused") {
    if (!canIssue(record, access)) return null;
    if (access.now < record.timer.due) return { ...record, revision, status: "scheduled" };
  } else if (action.type === "due") {
    if (record.rollFailed) return null;
    if (access.key === record.timer.key && access.now < record.timer.due) return null;
  } else if (action.type !== "issueNow") return null;
  if (!canIssue(record, access)) {
    return record.status === "paused" ? null : { ...record, revision, status: "paused" };
  }

  return { ...record, revision, status: "pending", issuedAt: access.now };
}
