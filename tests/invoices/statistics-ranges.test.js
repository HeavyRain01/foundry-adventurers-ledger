import test from "node:test";
import assert from "node:assert/strict";
import { createGameTimeService } from "../../scripts/invoices/game-time-service.js";
import { realCalendar } from "../../scripts/invoices/reporting-calendars.js";
import { reportBounds, timelineIntervals } from "../../scripts/invoices/statistics-periods-core.js";
import { parseDate, suggestedDates } from "../../scripts/invoices/statistics-dates-core.js";

process.env.TZ = "Europe/Amsterdam";
const calendar = realCalendar("en");
calendar.now = () => calendar.at(2021, 9, 19) + 3600;
const day = (year, month, date) => calendar.at(year, month, date);
const interval = (start, end, width = 740, period = "auto") =>
  timelineIntervals(calendar, { start, end }, period, width);
test("presets include today across month and year boundaries", () => {
  const starts = [
    ["day", day(2021, 9, 13)],
    ["week", day(2021, 8, 23)],
    ["month", day(2021, 6, 20)],
    ["year", day(2020, 9, 20)],
  ];
  for (const [range, start] of starts) assert.equal(reportBounds(calendar, range).start, start);
  const boundary = day(1881, 9, 1) + 123;
  assert.equal(reportBounds(calendar, "lifetime", null, boundary).start, boundary);
  assert.equal(reportBounds(calendar, "lifetime", null, Infinity).start, calendar.now());
});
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
test("manual and suggested dates round trip and Through follows the local calendar", () => {
  const from = day(2026, 3, 29);
  assert.equal(calendar.addDays(from, 1) - from, 23 * 3600);
  assert.equal(parseDate(calendar, "2026-02-29"), undefined);
  assert.equal(parseDate(calendar, "29 March 2026"), from);
  assert.deepEqual(suggestedDates(calendar, "29 mar", 2026), [from]);
  assert.deepEqual(suggestedDates(calendar, "Feb 30", 2026), []);
  assert.equal(interval(from, calendar.addDays(from, 1)).auto.starts.length, 1);
});

test("a registered reporting adapter follows the selected clock and unregisters cleanly", () => {
  let selection = "test:calendar";
  const service = createGameTimeService([], { selection: () => selection, worldTime: () => 0 });
  const remove = service.register({
    id: selection,
    label: "Test calendar",
    capture: () => ({ calendarId: "test", calendarLabel: "Test", display: "Day one" }),
    reportingCalendar: () => calendar,
  });
  assert.equal(service.reportingCalendar().calendar, calendar);
  const saved = service.capture();
  selection = "disabled";
  assert.equal(service.historyCalendar(saved), calendar);
  assert.equal(service.historyCalendar({ ...saved, calendarId: "other" }), undefined);
  assert.equal(service.historyCalendar({ ...saved, providerId: "other:clock" }), undefined);
  selection = "automatic";
  assert.equal(service.reportingCalendar().id, "test:calendar");
  remove();
  assert.equal(service.historyCalendar(saved), undefined);
  selection = "test:calendar";
  assert.deepEqual(service.reportingCalendar(), { id: selection });
});
