import test from "node:test";
import assert from "node:assert/strict";
import { realCalendar } from "../../../scripts/infrastructure/foundry/calendar/real-calendar.js";
import { parseDate, suggestedDates } from "../../../scripts/domains/calendar/dates-core.js";
import {
  periodStart,
  periodStarts,
  clockOffset,
} from "../../../scripts/domains/calendar/periods-core.js";
process.env.TZ = "Europe/Amsterdam";

const calendar = realCalendar("en");

calendar.now = () => calendar.at(2021, 9, 19) + 3600;

const day = (year, month, date) => calendar.at(year, month, date);

test("manual and suggested dates round trip and Through follows the local calendar", () => {
  const from = day(2026, 3, 29);

  assert.equal(calendar.addDays(from, 1) - from, 23 * 3600);
  assert.equal(parseDate(calendar, "2026-02-29"), undefined);
  assert.equal(parseDate(calendar, "29 March 2026"), from);
  assert.deepEqual(suggestedDates(calendar, "29 mar", 2026), [from]);
  assert.deepEqual(suggestedDates(calendar, "Feb 30", 2026), []);
});

test("monthless calendars honor custom weeks, short days and ordinal dates", () => {
  const monthless = {
    months: () => ["Year"],
    clock: { day: 1000, hour: 100, minute: 10 },
    at: (year, month, date) => year * 10000 + (date - 1) * 1000,
    parts: (time) => ({
      year: Math.floor(time / 10000),
      month: 1,
      day: (Math.floor(time / 1000) % 10) + 1,
      weekday: Math.floor(time / 1000) % 5,
    }),
    weekLength: 5,
    addDays: (time, days) => time + days * 1000,
  };

  assert.equal(parseDate(monthless, "10 Year 2"), 29000);
  assert.equal(parseDate(monthless, "11 Year 2"), undefined);
  assert.equal(periodStart(monthless, 29500, "week"), 25000);
  assert.deepEqual(
    periodStarts(monthless, { start: 29600, end: 31000 }, "month", 4),
    [20000, 30000],
  );
  assert.equal(clockOffset(monthless, 9, 9), 990);
  assert.ok(Number.isNaN(clockOffset(monthless, 10, 0)));
  assert.throws(
    () => periodStarts({ ...monthless, addDays: (time) => time }, { start: 1, end: 3 }, "day", 2),
    RangeError,
  );
});
