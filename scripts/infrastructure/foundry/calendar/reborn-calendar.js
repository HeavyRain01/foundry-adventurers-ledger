import { worldEventSeconds } from "../../../domains/calendar/game-time-core.js";
import { calendarWorkdays } from "./world-calendar.js";

// Reborn walks years one at a time when converting a timestamp. Bound typed dates.
const MAX_YEAR_DISTANCE = 10000;

function positive(quantity) {
  return Number.isSafeInteger(quantity) && quantity > 0;
}

function clockUnits({ hoursInDay, minutesInHour, secondsInMinute }) {
  if (![hoursInDay, minutesInHour, secondsInMinute].every(positive)) return;

  const hour = minutesInHour * secondsInMinute;
  const day = hour * hoursInDay;

  if (positive(day)) return { day, hour, minute: secondsInMinute };
}

function supportedMonth(month) {
  return Boolean(
    month.name &&
      !month.numericRepresentationOffset &&
      positive(month.numberOfDays) &&
      positive(month.numberOfLeapYearDays),
  );
}

function conversions(api, { id: calendarId, year: config }, clock) {
  function parts(seconds) {
    const date = api.timestampToDate(Math.floor(seconds), calendarId);

    return {
      year: date.year,
      month: date.month + 1,
      day: date.day + 1,
      weekday: date.dayOfTheWeek,
    };
  }

  function midnight(year, month, day) {
    if (Math.abs(year - config.yearZero) > MAX_YEAR_DISTANCE) return NaN;

    // Set every time field. Omitted values default to the live clock. Anchor at
    // day one so a leap day works even while the displayed year is a common year.
    const start = api.dateToTimestamp(
      { year, month: month - 1, day: 0, hour: 0, minute: 0, seconds: 0 },
      calendarId,
    );

    return start + (day - 1) * clock.day;
  }

  return { parts, at: midnight, addDays: (seconds, days) => seconds + days * clock.day };
}

function reversible(api, calendarId, clock, dates) {
  const now = Math.floor(game.time.worldTime);
  const date = api.timestampToDate(now, calendarId);
  const midnight = dates.at(date.year, date.month + 1, date.day + 1);
  const offset = date.hour * clock.hour + date.minute * clock.minute + date.second;

  if (!Number.isSafeInteger(midnight) || midnight + offset !== now) return false;

  const start = dates.parts(midnight);
  const tomorrow = dates.parts(midnight + clock.day);

  return (
    start.year === date.year &&
    start.month === date.month + 1 &&
    start.day === date.day + 1 &&
    dates.at(tomorrow.year, tomorrow.month, tomorrow.day) === midnight + clock.day
  );
}

function identity(calendar, clock, dates) {
  const { id: calendarId, year, leapYear, months, weekdays } = calendar;
  const origin = dates.at(year.yearZero, 1, 1);

  if (!Number.isSafeInteger(origin)) return;

  return JSON.stringify([
    calendarId,
    year.yearZero,
    origin,
    clock.day,
    clock.hour,
    clock.minute,
    weekdays.length,
    year.firstWeekday,
    leapYear?.rule,
    leapYear?.customMod,
    leapYear?.startingYear,
    months.map((month) => [
      month.numberOfDays,
      month.numberOfLeapYearDays,
      month.startingWeekday,
      month.intercalary,
      month.intercalaryInclude,
    ]),
  ]);
}

export function rebornCalendar(api, calendar) {
  const { id: calendarId, name, months, weekdays, time, year } = calendar;
  const clock = clockUnits(time ?? {});

  if (
    !clock ||
    !Number.isSafeInteger(year?.yearZero) ||
    !weekdays?.length ||
    !months?.length ||
    !months.every(supportedMonth)
  )
    return;
  if (typeof api.dateToTimestamp !== "function" || typeof api.timestampToDate !== "function")
    return;

  const dates = conversions(api, calendar, clock);
  const labels = months.map((month) => month.name.toLocaleLowerCase());

  if (new Set(labels).size !== months.length || !reversible(api, calendarId, clock, dates)) return;

  return {
    ...dates,
    identity: identity(calendar, clock, dates),
    label: name,
    clock,
    now: () => game.time.worldTime,
    eventTime: worldEventSeconds,
    ...calendarLabels(months, weekdays),
  };
}

function calendarLabels(months, weekdays) {
  const labels = months.map((month) => month.name);

  return {
    maxMonthDay: Math.max(
      ...months.flatMap((month) => [month.numberOfDays, month.numberOfLeapYearDays]),
    ),
    months: () => labels,
    shortMonth: (month) => months[month - 1].abbreviation || labels[month - 1],
    weekdays: weekdays.map((day) => day.name),
    weekLength: weekdays.length,
    workdays: calendarWorkdays(weekdays),
  };
}
