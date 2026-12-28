import test from "node:test";
import assert from "node:assert/strict";
import { realCalendar } from "../../../../scripts/infrastructure/foundry/calendar/real-calendar.js";
import { timelineIntervals } from "../../../../scripts/domains/reporting/statistics/statistics-intervals-core.js";
process.env.TZ = "Europe/Amsterdam";

const calendar = realCalendar("en");

calendar.now = () => calendar.at(2021, 9, 19) + 3600;

const day = (year, month, date) => calendar.at(year, month, date);

const interval = (start, end, width = 740, period = "auto") =>
  timelineIntervals(calendar, { start, end }, period, width);

test("all intersected buckets count even when empty, including partial endpoints", () => {
  const start = day(2024, 1, 1);

  for (const [unit, limit, next] of [
    ["day", day(2024, 2, 1), "week"],
    ["week", day(2024, 5, 27), "month"],
    ["month", day(2025, 1, 1), "year"],
    ["year", day(2036, 1, 1), "years"],
  ]) {
    assert.equal(interval(start + 400, limit, 1600).auto.unit, unit);
    assert.equal(interval(start + 400, limit + 1, 1600).auto.unit, next);
  }
});

test("pane width changes the interval and preserves an eligible manual choice", () => {
  const start = day(2021, 9, 6),
    end = day(2021, 9, 20);

  assert.equal(interval(start, end).auto.starts.length, 14);
  assert.equal(interval(start, end, 320).auto.starts.length, 2);
  assert.equal(interval(start, end, 320).selected.unit, "week");
  assert.equal(interval(start, end, 320, "day").period, "day");
  assert.equal(interval(start, end, 740, "month").period, "month");
  assert.equal(interval(day(1583, 1, 1), day(1722, 9, 20)).auto.span, 20);
});

test("a local spring transition stays in a single bucket", () => {
  const from = day(2026, 3, 29);

  assert.equal(interval(from, calendar.addDays(from, 1)).auto.starts.length, 1);
});
