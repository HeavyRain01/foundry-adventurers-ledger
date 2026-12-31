import { calendarFrame } from "./world-calendar.js";

function monthLengths(months, leap) {
  return months.flatMap((month, index) => {
    const days = leap ? (month.leapDays ?? month.days) : month.days;

    return days ? [{ index, days, name: game.i18n.localize(month.name) }] : [];
  });
}

function yearMonths(calendar, months) {
  const valid = (count) => Number.isSafeInteger(count) && count >= 0;

  if (
    months.some(
      (month) => !month.name || !valid(month.days) || !valid(month.leapDays ?? month.days),
    )
  )
    return;

  const ordinary = monthLengths(months, false);
  const extended = monthLengths(months, true);

  if (!ordinary.length || !extended.length) return;
  for (const entries of [ordinary, extended]) {
    const names = entries.map((entry) => entry.name.toLocaleLowerCase());

    if (new Set(names).size !== names.length) return;
  }

  return (year) => (calendar.isLeapYear(year) ? extended : ordinary);
}

// Mini's day is month-relative and Timekeeping's day is year-relative.
// Both accept the first day of a year, including Mini's PF2e epoch offset.
function firstDay(calendar, year) {
  return calendar.componentsToTime({ year, month: 0, day: 0, hour: 0, minute: 0, second: 0 });
}

function datesFor({ calendar, yearOffset }, layout, clock) {
  function midnight(year, month, day) {
    if (!Number.isSafeInteger(year) || !Number.isSafeInteger(day)) return NaN;

    const months = layout(year);

    if (month < 1 || month > months.length) return NaN;

    const before = months.slice(0, month - 1).reduce((sum, entry) => sum + entry.days, 0);
    const start = firstDay(calendar, year - yearOffset);

    return start + (before + day - 1) * clock.day;
  }

  function parts(seconds) {
    const date = calendar.timeToComponents(Math.floor(seconds));
    const year = date.year + yearOffset;
    const month = layout(year).findIndex((entry) => entry.index === date.month) + 1;

    return { year, month, day: date.dayOfMonth + 1, weekday: date.dayOfWeek };
  }

  return { at: midnight, parts, months: (year) => layout(year).map((month) => month.name) };
}

function reversible(calendar, dates, frame) {
  const now = Math.floor(frame.now());
  const current = calendar.timeToComponents(now);
  const { year, month, day, weekday } = dates.parts(now);
  const { clock, weekLength } = frame;
  const start = dates.at(year, month, day);
  const offset = current.hour * clock.hour + current.minute * clock.minute + current.second;

  if (!month || !Number.isSafeInteger(start) || start + offset !== now) return false;
  if (!Number.isInteger(weekday) || weekday < 0 || weekday >= weekLength) return false;

  const tomorrow = dates.parts(start + clock.day);

  return dates.at(tomorrow.year, tomorrow.month, tomorrow.day) === start + clock.day;
}

function identity({ sourceId, calendar, yearOffset }, frame, months) {
  const years = calendar.years;
  const baseYear = yearOffset ? 0 : (years.yearZero ?? 0);
  const origin = firstDay(calendar, baseYear);

  if (!Number.isSafeInteger(origin)) return;

  return JSON.stringify([
    sourceId,
    baseYear,
    origin,
    frame.clock,
    frame.weekLength,
    years.firstWeekday,
    years.resetWeekdays,
    years.leapYear?.leapStart,
    years.leapYear?.leapInterval,
    months.map((month) => [month.days, month.leapDays, month.intercalary, month.startingWeekday]),
  ]);
}

function dayLength({ hoursPerDay, minutesPerHour, secondsPerMinute }) {
  const duration = hoursPerDay * minutesPerHour * secondsPerMinute;

  if (
    [hoursPerDay, minutesPerHour, secondsPerMinute, duration].every(
      (unit) => Number.isSafeInteger(unit) && unit > 0,
    )
  )
    return duration;
}

export function extensionCalendar(source) {
  const calendar = source?.calendar;
  const months = calendar?.months?.values;

  if (
    !months?.length ||
    !calendar.days?.values?.length ||
    !calendar.years ||
    typeof calendar.componentsToTime !== "function" ||
    typeof calendar.isLeapYear !== "function"
  )
    return;

  const duration = dayLength(calendar.days);
  const layout = yearMonths(calendar, months);

  if (!duration || !layout) return;

  const frame = calendarFrame(calendar, months, duration);
  const dates = datesFor(source, layout, frame.clock);

  if (!reversible(calendar, dates, frame)) return;

  return {
    ...frame,
    ...dates,
    variableMonths: months.some((month) => month.days === 0 || month.leapDays === 0),
    irregularWeek: Boolean(
      calendar.years.resetWeekdays ||
        months.some((month) => month.intercalary || Number.isFinite(month.startingWeekday)),
    ),
    identity: identity(source, frame, months),
  };
}
