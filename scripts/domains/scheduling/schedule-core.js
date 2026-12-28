import { SCHEDULE_MODE, PRESET } from "./schedule-options-core.js";
import { nextDue, normalizeRecurrence } from "./recurrence-core.js";
import { fullDate } from "../calendar/dates-core.js";
import { clockOffset, dayStart } from "../calendar/periods-core.js";
import { finalInstallment } from "./installments-core.js";

function firstTiming(calendar, draft) {
  const now = calendar.now();
  const repeating = draft.mode === SCHEDULE_MODE.REPEAT;
  const today = dayStart(calendar, now);
  const first = repeating && draft.startToday ? today : draft.first;
  const follows = repeating && draft.followClock;
  const minuteOffset = Math.floor((now - today) / calendar.clock.minute) * calendar.clock.minute;
  const offset = follows ? minuteOffset : clockOffset(calendar, draft.hour, draft.minute);
  const immediate = follows && draft.startToday;
  const due = immediate ? now : first + offset;

  return { first, offset, immediate, due, valid: Number.isFinite(due) && (immediate || due > now) };
}

function recurrence(calendar, draft, schedule, timing) {
  const rule = schedule.rule;
  const due = draft.startToday !== undefined ? timing.due : schedule.due;
  const offset =
    draft.repeatHour === undefined || rule.kind === PRESET.HOURLY
      ? timing.offset
      : clockOffset(calendar, draft.repeatHour, draft.repeatMinute);

  if (!Number.isFinite(offset)) return { error: "InvalidScheduleDate" };
  rule.offset = offset;

  const start = dayStart(calendar, due);
  const second =
    rule.kind === PRESET.HOURLY
      ? due + calendar.clock.hour
      : rule.kind === PRESET.MONTHLY || rule.kind === PRESET.WEEKDAYS
        ? nextDue(calendar, rule, due, calendar.addDays(start, 1) - 1)
        : calendar.addDays(start, rule.days) + offset;
  const installments = draft.installments;

  if (installments == null) return { ...schedule, due, second };
  if (!Number.isSafeInteger(installments) || installments < 1)
    return { error: "InvalidInstallments" };

  return boundedSchedule(calendar, rule, schedule, due, second, installments);
}

function boundedSchedule(calendar, rule, schedule, due, second, installments) {
  try {
    const final = finalInstallment(calendar, rule, due, second, installments);

    if (!Number.isSafeInteger(Math.floor(final)) || !Number.isFinite(calendar.parts(final).year))
      return { error: "InvalidInstallments" };

    return { ...schedule, due, second, installments, final };
  } catch {
    return { error: "InvalidInstallments" };
  }
}

/** Resolve a composer draft against the matching live clock. All dates use world seconds. */
export function resolveSchedule(calendar, draft) {
  if (!calendar || calendar.key !== draft.key) return { error: "ScheduleUnavailable" };

  const timing = firstTiming(calendar, draft);

  if (!timing.valid) return { error: "InvalidScheduleDate" };

  const schedule = normalizeRecurrence(calendar, draft, timing.first, draft.second, timing.offset);

  if (schedule?.error) return schedule;
  if (!schedule) return { error: "InvalidScheduleDate" };

  const plan =
    draft.mode === SCHEDULE_MODE.ONCE ? schedule : recurrence(calendar, draft, schedule, timing);

  return {
    ...plan,
    key: calendar.key,
    preset: draft.mode === SCHEDULE_MODE.ONCE ? SCHEDULE_MODE.ONCE : draft.preset,
  };
}

/** First repeat after the supplied world second, or null at the end of the series. */
export function nextInstallment(calendar, timer, after = timer.due) {
  const anchor = timer.second ?? timer.due;
  const next = after < anchor ? anchor : nextDue(calendar, timer.rule, anchor, after);

  return timer.final != null && next > timer.final ? null : next;
}

export function occurrenceLabel(calendar, time) {
  const { year, month, day, weekday } = calendar.parts(time);
  const dayName = calendar.weekdays?.[weekday];
  const elapsed = time - calendar.at(year, month, day);
  const hour = Math.floor(elapsed / calendar.clock.hour);
  const minute = Math.floor((elapsed % calendar.clock.hour) / calendar.clock.minute);

  return (
    (dayName ? dayName + ", " : "") +
    fullDate(calendar, time) +
    " · " +
    [hour, minute].map((unit) => String(unit).padStart(2, "0")).join(":")
  );
}
