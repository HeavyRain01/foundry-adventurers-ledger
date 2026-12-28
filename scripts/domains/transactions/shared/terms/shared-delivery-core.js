import { SharedStatus } from "../shared-options-core.js";
import { SCHEDULE_MODE } from "../../../scheduling/schedule-options-core.js";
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

  return { ...record, status: SharedStatus.SCHEDULED, timer: structuredClone(timer) };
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

function reschedule(record, action, access, revision) {
  if (!futureOnce(action.timer, access)) return null;

  const { rollFailed, ...scheduled } = record;

  return {
    ...scheduled,
    revision,
    status: SharedStatus.SCHEDULED,
    timer: structuredClone(action.timer),
  };
}

export function advanceSharedSchedule(record, action, access) {
  if (
    !access.isGM ||
    !supportedShared(record) ||
    ![SharedStatus.SCHEDULED, SharedStatus.PAUSED].includes(record.status) ||
    record.id !== action?.quoteId ||
    record.revision !== action.revision
  )
    return null;

  const revision = record.revision + 1;

  if (action.type === "cancel") return { ...record, revision, status: SharedStatus.CANCELLED };
  if (action.type === "reschedule") return reschedule(record, action, access, revision);
  if (!Number.isFinite(access.now)) return null;
  if (action.type === "checkClock" && record.status === SharedStatus.PAUSED) {
    if (!canIssue(record, access)) return null;
    if (access.now < record.timer.due)
      return { ...record, revision, status: SharedStatus.SCHEDULED };
  } else if (action.type === "due") {
    if (record.rollFailed) return null;
    if (access.key === record.timer.key && access.now < record.timer.due) return null;
  } else if (action.type !== "issueNow") return null;
  if (!canIssue(record, access)) {
    return record.status === SharedStatus.PAUSED
      ? null
      : { ...record, revision, status: SharedStatus.PAUSED };
  }

  return { ...record, revision, status: SharedStatus.PENDING, issuedAt: access.now };
}
