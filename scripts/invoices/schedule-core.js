import { fullDate } from "../domains/calendar/dates-core.js";

import { clockOffset, dayStart } from "../domains/calendar/periods-core.js";
import { finalInstallment } from "./installments-core.js";

export const presets = [
  "hourly",
  "daily",
  "weekdays",
  "weekly",
  "monthly",
  "monthStart",
  "monthEnd",
  "custom",
];

function monthStart(calendar, time, offset) {
  const { year, month } = calendar.parts(time);

  if (offset === 1 && month === calendar.months(year).length) return calendar.at(year + 1, 1, 1);

  return calendar.at(year, month + offset, 1);
}

function monthlyDate(calendar, rule, time) {
  const end = calendar.addDays(monthStart(calendar, time, 1), -1);
  const day = Math.min(rule.anchor, calendar.parts(end).day);

  return calendar.addDays(monthStart(calendar, time, 0), day - 1) + rule.offset;
}

function weekday(calendar, time, days) {
  for (let index = 0; index < calendar.weekLength; index++) {
    if (days.includes(calendar.parts(time).weekday)) return time;
    time = calendar.addDays(time, 1);
  }
  throw Error("No working days in calendar");
}

export function nextDue(calendar, rule, due, after = due) {
  if (rule.kind === "once") return null;

  const clock = calendar.clock;

  if (rule.kind === "monthly") {
    let candidate = monthlyDate(calendar, rule, after);

    if (candidate <= after) candidate = monthlyDate(calendar, rule, monthStart(calendar, after, 1));

    return candidate;
  }
  if (rule.kind === "weekdays") {
    const { year, month, day } = calendar.parts(after);
    const today = calendar.at(year, month, day) + rule.offset;

    return weekday(
      calendar,
      today > after ? today : calendar.addDays(today, 1),
      rule.weekdays ?? calendar.workdays,
    );
  }

  const interval = rule.kind === "hourly" ? clock.hour : rule.days * clock.day;

  return due + (Math.floor((after - due) / interval) + 1) * interval;
}

function weekdayRule(calendar, draft, first, offset) {
  const days = draft.weekdays === undefined ? calendar.workdays : draft.weekdays;

  if (
    !Array.isArray(days) ||
    !days.length ||
    days.some((day) => !Number.isInteger(day) || day < 0 || day >= calendar.weekLength)
  )
    return { error: "ChooseRepeatDay" };

  const weekdays = [...new Set(days)].sort((left, right) => left - right);

  return {
    rule: { kind: "weekdays", offset, weekdays },
    due: weekday(calendar, first + offset, weekdays),
  };
}

function normalize(calendar, draft, first, second, offset) {
  const preset = draft.mode === "once" ? "once" : draft.preset;
  const base = { kind: preset, offset };

  if (preset === "weekdays") return weekdayRule(calendar, draft, first, offset);

  const anchor =
    preset === "monthly" && draft.monthDay !== undefined
      ? draft.monthDay
      : calendar.parts(first).day;

  if (
    preset === "monthly" &&
    (!Number.isSafeInteger(anchor) || anchor < 1 || anchor > calendar.maxMonthDay)
  )
    return { error: "InvalidRepeatMonthDay" };

  const monthly = { kind: "monthly", offset, anchor };

  if (preset === "monthEnd") monthly.anchor = Number.MAX_SAFE_INTEGER;
  if (preset === "monthStart") monthly.anchor = 1;
  if (["monthly", "monthStart", "monthEnd"].includes(preset)) {
    if (calendar.monthless) return;

    let due = monthlyDate(calendar, monthly, first);

    if (due < first + offset) due = monthlyDate(calendar, monthly, monthStart(calendar, first, 1));

    return { rule: monthly, due };
  }
  if (preset === "custom") return customRule(calendar, draft, monthly, first, second, offset);
  if (!["once", "hourly", "daily", "weekly"].includes(preset)) return;

  return {
    rule: { ...base, days: preset === "weekly" ? calendar.weekLength : 1 },
    due: first + offset,
  };
}

function customRule(calendar, draft, monthly, first, second, offset) {
  const days = (second - first) / calendar.clock.day;

  if (!Number.isSafeInteger(days) || days < 1) return;

  const due = first + offset;
  const endRule = { ...monthly, anchor: Number.MAX_SAFE_INTEGER };
  const lastDay =
    !calendar.monthless &&
    monthlyDate(calendar, endRule, first) === due &&
    nextDue(calendar, endRule, due) === second + offset;
  const matchesMonth = !calendar.monthless && nextDue(calendar, monthly, due) === second + offset;
  const choices = [
    "interval",
    ...(matchesMonth ? ["monthly"] : []),
    ...(lastDay && monthly.anchor < 31 ? ["monthEnd"] : []),
  ];

  if (lastDay && matchesMonth && monthly.anchor >= 31) choices[1] = "monthEnd";

  const preferred = choices.includes(draft.interpretation) ? draft.interpretation : choices[0];
  const rule =
    preferred === "monthly"
      ? monthly
      : preferred === "monthEnd"
        ? endRule
        : { kind: "interval", days, offset };

  return { due, rule, choices };
}

function firstTiming(calendar, draft) {
  const now = calendar.now();
  const repeating = draft.mode === "repeat";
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
    draft.repeatHour === undefined || rule.kind === "hourly"
      ? timing.offset
      : clockOffset(calendar, draft.repeatHour, draft.repeatMinute);

  if (!Number.isFinite(offset)) return { error: "InvalidScheduleDate" };
  rule.offset = offset;

  const start = dayStart(calendar, due);
  const second =
    rule.kind === "hourly"
      ? due + calendar.clock.hour
      : rule.kind === "monthly" || rule.kind === "weekdays"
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

export function resolveSchedule(calendar, draft) {
  if (!calendar || calendar.key !== draft.key) return { error: "ScheduleUnavailable" };

  const timing = firstTiming(calendar, draft);

  if (!timing.valid) return { error: "InvalidScheduleDate" };

  const schedule = normalize(calendar, draft, timing.first, draft.second, timing.offset);

  if (schedule?.error) return schedule;
  if (!schedule) return { error: "InvalidScheduleDate" };

  const plan = draft.mode === "once" ? schedule : recurrence(calendar, draft, schedule, timing);

  return { ...plan, key: calendar.key, preset: draft.mode === "once" ? "once" : draft.preset };
}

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
