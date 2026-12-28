export const CALENDAR_UNIT = Object.freeze({
  DAY: "day",
  WEEK: "week",
  MONTH: "month",
  YEAR: "year",
});

export function dayStart(calendar, time) {
  const { year, month, day } = calendar.parts(time);

  return calendar.at(year, month, day);
}

export function clockOffset(calendar, hour, minute) {
  const clock = calendar.clock;

  if (
    !Number.isInteger(hour) ||
    hour < 0 ||
    hour >= clock.day / clock.hour ||
    !Number.isInteger(minute) ||
    minute < 0 ||
    minute >= clock.hour / clock.minute
  )
    return NaN;

  return hour * clock.hour + minute * clock.minute;
}

export function daysInMonth(calendar, year, month, months = calendar.months(year).length) {
  const next = month === months ? calendar.at(year + 1, 1, 1) : calendar.at(year, month + 1, 1);

  return calendar.parts(calendar.addDays(next, -1)).day;
}

function monthOffset(calendar, year, month, offset) {
  month += offset;
  while (month < 1) month += calendar.months(--year).length;
  while (month > calendar.months(year).length) month -= calendar.months(year++).length;

  return { year, month };
}

/** Inclusive start of a window ending today, clamped to a valid date. */
export function previousMonths(calendar, now, months) {
  const date = calendar.parts(now);
  const target = monthOffset(calendar, date.year, date.month, -months);
  const next = monthOffset(calendar, target.year, target.month, 1);
  const last = calendar.parts(calendar.at(next.year, next.month, 1) - 1).day;

  return calendar.addDays(calendar.at(target.year, target.month, Math.min(date.day, last)), 1);
}

export function periodStart(calendar, time, unit) {
  const { year, month, day, weekday } = calendar.parts(time);

  if (unit === CALENDAR_UNIT.YEAR) return calendar.at(year, 1, 1);
  if (unit === CALENDAR_UNIT.MONTH) return calendar.at(year, month, 1);

  const start = calendar.at(year, month, day);

  return unit === CALENDAR_UNIT.WEEK ? calendar.addDays(start, -weekday) : start;
}

function advance(calendar, time, unit) {
  if (unit === CALENDAR_UNIT.DAY || unit === CALENDAR_UNIT.WEEK)
    return calendar.addDays(time, unit === CALENDAR_UNIT.DAY ? 1 : calendar.weekLength);

  const { year, month } = calendar.parts(time);

  if (unit === CALENDAR_UNIT.YEAR) return calendar.at(year + 1, 1, 1);

  const next = monthOffset(calendar, year, month, 1);

  return calendar.at(next.year, next.month, 1);
}

/** Collect intersecting periods up to one past the limit so callers can detect overflow. */
export function periodStarts(calendar, bounds, unit, limit) {
  const starts = [];
  let start = periodStart(calendar, bounds.start, unit);

  while (start < bounds.end && starts.length <= limit) {
    starts.push(start);

    const next = advance(calendar, start, unit);

    if (!(next > start)) throw RangeError("Calendar interval must advance.");
    start = next;
  }

  return starts;
}
