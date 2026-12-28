import { occurrenceLabel, resolveSchedule } from "./schedule-core.js";
import { MAX_MANUAL_DAYS, timerMode } from "./schedule-options-core.js";

export function scheduledTimer(calendar, draft) {
  const timer = resolveSchedule(calendar, draft);

  return timer.error ? timer : { ...timer, label: occurrenceLabel(calendar, timer.due) };
}

/** A saved series retains its style. Preserving an existing timer needs no live clock. */
export function updatedTimer(current, timing, calendar) {
  if (timing?.preserve) return current.timer;
  if (!current.timer) {
    const days = timing?.manualDays;

    return Number.isSafeInteger(days) && days >= 1 && days <= MAX_MANUAL_DAYS
      ? undefined
      : { error: "ScheduleChanged" };
  }
  if (timing?.mode !== timerMode(current.timer) || timing.manualDays)
    return { error: "ScheduleChanged" };

  return scheduledTimer(calendar, timing);
}
