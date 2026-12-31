import { SCHEDULE_MODE, PRESET, MONTHLY_PRESETS, INTERVAL } from "./schedule-options-core.js";

const LAST_LONG_MONTH_DAY = 31;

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
  // A festival can interrupt a week or reset it at the next month.
  const horizon = calendar.irregularWeek
    ? calendar.maxMonthDay + calendar.weekLength
    : calendar.weekLength;

  for (let index = 0; index < horizon; index++) {
    if (days.includes(calendar.parts(time).weekday)) return time;
    time = calendar.addDays(time, 1);
  }
  throw Error("No working days in calendar");
}

export function nextDue(calendar, rule, due, after = due) {
  if (rule.kind === SCHEDULE_MODE.ONCE) return null;

  const clock = calendar.clock;

  if (rule.kind === PRESET.MONTHLY) {
    let candidate = monthlyDate(calendar, rule, after);

    if (candidate <= after) candidate = monthlyDate(calendar, rule, monthStart(calendar, after, 1));

    return candidate;
  }
  if (rule.kind === PRESET.WEEKDAYS) {
    const { year, month, day } = calendar.parts(after);
    const today = calendar.at(year, month, day) + rule.offset;

    return weekday(
      calendar,
      today > after ? today : calendar.addDays(today, 1),
      rule.weekdays ?? calendar.workdays,
    );
  }

  const interval = rule.kind === PRESET.HOURLY ? clock.hour : rule.days * clock.day;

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
    rule: { kind: PRESET.WEEKDAYS, offset, weekdays },
    due: weekday(calendar, first + offset, weekdays),
  };
}

export function normalizeRecurrence(calendar, draft, first, second, offset) {
  const preset = draft.mode === SCHEDULE_MODE.ONCE ? SCHEDULE_MODE.ONCE : draft.preset;
  const base = { kind: preset, offset };

  if (preset === PRESET.WEEKDAYS) return weekdayRule(calendar, draft, first, offset);

  const anchor =
    preset === PRESET.MONTHLY && draft.monthDay !== undefined
      ? draft.monthDay
      : calendar.parts(first).day;

  if (
    preset === PRESET.MONTHLY &&
    (!Number.isSafeInteger(anchor) || anchor < 1 || anchor > calendar.maxMonthDay)
  )
    return { error: "InvalidRepeatMonthDay" };

  const monthly = { kind: PRESET.MONTHLY, offset, anchor };

  if (preset === PRESET.MONTH_END) monthly.anchor = Number.MAX_SAFE_INTEGER;
  if (preset === PRESET.MONTH_START) monthly.anchor = 1;
  if (MONTHLY_PRESETS.includes(preset)) {
    if (calendar.monthless) return;

    let due = monthlyDate(calendar, monthly, first);

    if (due < first + offset) due = monthlyDate(calendar, monthly, monthStart(calendar, first, 1));

    return { rule: monthly, due };
  }
  if (preset === PRESET.CUSTOM) return customRule(calendar, draft, monthly, first, second, offset);
  if (![SCHEDULE_MODE.ONCE, PRESET.HOURLY, PRESET.DAILY, PRESET.WEEKLY].includes(preset)) return;

  return {
    rule: { ...base, days: preset === PRESET.WEEKLY ? calendar.weekLength : 1 },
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
    INTERVAL,
    ...(matchesMonth ? [PRESET.MONTHLY] : []),
    ...(lastDay && monthly.anchor < LAST_LONG_MONTH_DAY ? [PRESET.MONTH_END] : []),
  ];

  if (lastDay && matchesMonth && monthly.anchor >= LAST_LONG_MONTH_DAY)
    choices[1] = PRESET.MONTH_END;

  const preferred = choices.includes(draft.interpretation) ? draft.interpretation : choices[0];
  const rule =
    preferred === PRESET.MONTHLY
      ? monthly
      : preferred === PRESET.MONTH_END
        ? endRule
        : { kind: INTERVAL, days, offset };

  return { due, rule, choices };
}
