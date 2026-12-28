import { readEndpoint } from "../calendar/dates-core.js";
import { REPORT_RANGE } from "./report-options-core.js";
import { dayStart, previousMonths } from "../calendar/periods-core.js";

export function reportBounds(calendar, range, custom, earliest) {
  const now = calendar.now();
  const today = dayStart(calendar, now);

  if (range === REPORT_RANGE.CUSTOM && custom) return custom;

  let start;

  if (range === REPORT_RANGE.LIFETIME) start = Math.min(earliest ?? now, now);
  else if (range === REPORT_RANGE.LAST_3_MONTHS) start = previousMonths(calendar, now, 3);
  else if (range === REPORT_RANGE.PAST_YEAR)
    start = previousMonths(calendar, now, calendar.months(calendar.parts(now).year - 1).length);
  else
    start = calendar.addDays(
      today,
      range === REPORT_RANGE.LAST_4_WEEKS ? 1 - 4 * calendar.weekLength : -6,
    );

  return { start, through: today, end: calendar.addDays(today, 1), now };
}

function selectedDay(calendar, text) {
  const time = readEndpoint(calendar, text);

  return Number.isFinite(time) ? dayStart(calendar, time) : undefined;
}

/** Inclusive From and Through dates, with an exclusive end in calendar seconds. */
export function customRange({ calendar, identity }, fromText, throughText) {
  const start = selectedDay(calendar, fromText);
  const through = selectedDay(calendar, throughText);

  if (start === undefined) return { problem: { index: 0 } };
  if (through === undefined || through < start)
    return { problem: { index: 1, reversed: through < start } };

  return { range: { start, through, end: calendar.addDays(through, 1), identity } };
}
