import {
  TIMELINE_PERIOD,
  INTERVAL_REASON,
} from "../domains/reporting/statistics/statistics-filters-core.js";
import { REPORT_RANGE } from "../domains/reporting/report-options-core.js";

function monthOffset(calendar, year, month, offset) {
  month += offset;
  while (month < 1) month += calendar.months(--year).length;
  while (month > calendar.months(year).length) month -= calendar.months(year++).length;

  return { year, month };
}

function previousMonths(calendar, now, months) {
  const date = calendar.parts(now);
  const target = monthOffset(calendar, date.year, date.month, -months);
  const next = monthOffset(calendar, target.year, target.month, 1);
  const last = calendar.parts(calendar.at(next.year, next.month, 1) - 1).day;

  return calendar.addDays(calendar.at(target.year, target.month, Math.min(date.day, last)), 1);
}

export function reportBounds(calendar, range, custom, earliest) {
  const now = calendar.now();
  const { year, month, day } = calendar.parts(now);
  const today = calendar.at(year, month, day);

  if (range === REPORT_RANGE.CUSTOM && custom) return custom;

  let start;

  if (range === REPORT_RANGE.LIFETIME) start = Math.min(earliest ?? now, now);
  else if (range === REPORT_RANGE.LAST_3_MONTHS) start = previousMonths(calendar, now, 3);
  else if (range === REPORT_RANGE.PAST_YEAR)
    start = previousMonths(calendar, now, calendar.months(year - 1).length);
  else
    start = calendar.addDays(
      today,
      range === REPORT_RANGE.LAST_4_WEEKS ? 1 - 4 * calendar.weekLength : -6,
    );

  return { start, through: today, end: calendar.addDays(today, 1), now };
}

export function periodStart(calendar, time, unit) {
  const { year, month, day, weekday } = calendar.parts(time);

  if (unit === TIMELINE_PERIOD.YEAR) return calendar.at(year, 1, 1);
  if (unit === TIMELINE_PERIOD.MONTH) return calendar.at(year, month, 1);

  const start = calendar.at(year, month, day);

  return unit === TIMELINE_PERIOD.WEEK ? calendar.addDays(start, -weekday) : start;
}

function advance(calendar, time, unit) {
  if (unit === TIMELINE_PERIOD.DAY || unit === TIMELINE_PERIOD.WEEK)
    return calendar.addDays(time, unit === TIMELINE_PERIOD.DAY ? 1 : calendar.weekLength);

  const { year, month } = calendar.parts(time);

  if (unit === TIMELINE_PERIOD.YEAR) return calendar.at(year + 1, 1, 1);

  const next = monthOffset(calendar, year, month, 1);

  return calendar.at(next.year, next.month, 1);
}

function boundaries(calendar, bounds, unit, limit) {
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

const INTERVAL_LIMITS = Object.freeze({
  [TIMELINE_PERIOD.DAY]: 31,
  [TIMELINE_PERIOD.WEEK]: 21,
  [TIMELINE_PERIOD.MONTH]: 12,
  [TIMELINE_PERIOD.YEAR]: 12,
});

function interval(calendar, bounds, unit, plotWidth) {
  const cap = INTERVAL_LIMITS[unit];
  const budget = Math.max(1, Math.floor(plotWidth / (unit === TIMELINE_PERIOD.WEEK ? 64 : 48)));
  const starts = boundaries(calendar, bounds, unit, cap);
  const reason =
    starts.length > cap
      ? INTERVAL_REASON.LIMIT
      : starts.length > budget
        ? INTERVAL_REASON.WIDTH
        : "";

  return { unit, starts, reason };
}

function yearSpans(calendar, bounds, plotWidth) {
  const first = calendar.parts(bounds.start).year;
  const last = calendar.parts(bounds.end - 1).year;
  const budget = Math.max(1, Math.min(12, Math.floor(plotWidth / 104)));
  const span = Math.ceil((last - first + 1) / budget);
  const starts = [];

  for (let year = first; year <= last; year += span) starts.push(calendar.at(year, 1, 1));

  return { unit: TIMELINE_PERIOD.YEARS, span, starts, last };
}

export function timelineIntervals(calendar, bounds, period, plotWidth) {
  const choices = Object.keys(INTERVAL_LIMITS).map((unit) =>
    interval(calendar, bounds, unit, plotWidth),
  );

  if (choices.every((choice) => choice.reason))
    choices.push(yearSpans(calendar, bounds, plotWidth));

  const auto = choices.find((choice) => !choice.reason);
  const position = choices.findIndex((choice) => choice.unit === period);
  const selected =
    position < 0
      ? auto
      : (choices.slice(position).find((choice) => choice.reason !== INTERVAL_REASON.LIMIT) ?? auto);

  return {
    choices,
    auto,
    selected,
    period: period === TIMELINE_PERIOD.AUTO ? TIMELINE_PERIOD.AUTO : selected.unit,
  };
}

export function intervalSignature(intervals) {
  return intervals.choices
    .map((choice) => [choice.unit, choice.reason, choice.span].join(":"))
    .join("|");
}
