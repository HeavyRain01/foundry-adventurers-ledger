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
  if (range === "custom" && custom) return custom;
  let start;
  if (range === "lifetime") start = Math.min(earliest ?? now, now);
  else if (range === "month") start = previousMonths(calendar, now, 3);
  else if (range === "year")
    start = previousMonths(calendar, now, calendar.months(year - 1).length);
  else start = calendar.addDays(today, range === "week" ? 1 - 4 * calendar.weekLength : -6);
  return { start, through: today, end: calendar.addDays(today, 1), now };
}

export function periodStart(calendar, time, unit) {
  const { year, month, day, weekday } = calendar.parts(time);
  if (unit === "year") return calendar.at(year, 1, 1);
  if (unit === "month") return calendar.at(year, month, 1);
  const start = calendar.at(year, month, day);
  return unit === "week" ? calendar.addDays(start, -weekday) : start;
}

function advance(calendar, time, unit) {
  if (unit === "day" || unit === "week")
    return calendar.addDays(time, unit === "day" ? 1 : calendar.weekLength);
  const { year, month } = calendar.parts(time);
  if (unit === "year") return calendar.at(year + 1, 1, 1);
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

const intervalLimits = { day: 31, week: 21, month: 12, year: 12 };

function interval(calendar, bounds, unit, plotWidth) {
  const cap = intervalLimits[unit];
  const budget = Math.max(1, Math.floor(plotWidth / (unit === "week" ? 64 : 48)));
  const starts = boundaries(calendar, bounds, unit, cap);
  const reason = starts.length > cap ? "limit" : starts.length > budget ? "width" : "";
  return { unit, starts, reason };
}

function yearSpans(calendar, bounds, plotWidth) {
  const first = calendar.parts(bounds.start).year;
  const last = calendar.parts(bounds.end - 1).year;
  const budget = Math.max(1, Math.min(12, Math.floor(plotWidth / 104)));
  const span = Math.ceil((last - first + 1) / budget);
  const starts = [];
  for (let year = first; year <= last; year += span) starts.push(calendar.at(year, 1, 1));
  return { unit: "years", span, starts, last };
}

export function timelineIntervals(calendar, bounds, period, plotWidth) {
  const choices = ["day", "week", "month", "year"].map((unit) =>
    interval(calendar, bounds, unit, plotWidth),
  );
  if (choices.every((choice) => choice.reason))
    choices.push(yearSpans(calendar, bounds, plotWidth));
  const auto = choices.find((choice) => !choice.reason);
  const position = choices.findIndex((choice) => choice.unit === period);
  const selected =
    position < 0
      ? auto
      : (choices.slice(position).find((choice) => choice.reason !== "limit") ?? auto);
  return { choices, auto, selected, period: period === "auto" ? "auto" : selected.unit };
}

export function intervalSignature(intervals) {
  return intervals.choices
    .map((choice) => [choice.unit, choice.reason, choice.span].join(":"))
    .join("|");
}
