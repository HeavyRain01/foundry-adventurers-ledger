import { nextInstallment, occurrenceLabel } from "./schedule-core.js";

function worldOccurrence(due) {
  return "world:" + due;
}

function matchesClock(timer, key, now, early) {
  return timer.key === key && Number.isFinite(timer.due) && (early || timer.due <= now);
}

/** Early issuance bypasses only the world time check. */
export function dueOccurrence(timer, key, now, occurrence, early) {
  return matchesClock(timer, key, now, early) && occurrence === worldOccurrence(timer.due);
}

export function readyToIssue(record, calendar, early = false) {
  if (!calendar || !record?.timer || record.cancelled || record.calendarPending) return false;

  return matchesClock(record.timer, calendar.key, early ? undefined : calendar.now(), early);
}

/** Skip missed repeats after a jump. Advance only after successful issuance. */
export function planOccurrence(calendar, timer) {
  const due = nextInstallment(calendar, timer, Math.max(timer.due, calendar.now()));
  const label = due === null ? null : occurrenceLabel(calendar, due);

  return {
    occurrence: worldOccurrence(timer.due),
    timing: { occurrenceTime: timer.label, planned: label },
    timer: { ...timer, due, label },
  };
}

export function advancedSchedule(record, lastIssued, timer) {
  return {
    ...record,
    issuedCount: (record.issuedCount ?? 0) + 1,
    lastIssued,
    ...(timer && { timer }),
  };
}
