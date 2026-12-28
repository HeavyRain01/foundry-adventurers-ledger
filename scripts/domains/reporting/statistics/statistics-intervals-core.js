import { periodStarts } from "../../calendar/periods-core.js";
import { TIMELINE_PERIOD, INTERVAL_REASON } from "./statistics-filters-core.js";

const INTERVAL_LIMITS = Object.freeze({
  [TIMELINE_PERIOD.DAY]: 31,
  [TIMELINE_PERIOD.WEEK]: 21,
  [TIMELINE_PERIOD.MONTH]: 12,
  [TIMELINE_PERIOD.YEAR]: 12,
});

function interval(calendar, bounds, unit, plotWidth) {
  const cap = INTERVAL_LIMITS[unit];
  const budget = Math.max(1, Math.floor(plotWidth / (unit === TIMELINE_PERIOD.WEEK ? 64 : 48)));
  const starts = periodStarts(calendar, bounds, unit, cap);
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
