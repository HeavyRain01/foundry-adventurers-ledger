import test from "node:test";
import assert from "node:assert/strict";
import { realCalendar } from "../../../scripts/infrastructure/foundry/calendar/real-calendar.js";
import {
  customRange,
  reportBounds,
} from "../../../scripts/domains/reporting/report-ranges-core.js";
process.env.TZ = "Europe/Amsterdam";

const calendar = realCalendar("en");

calendar.now = () => calendar.at(2021, 9, 19) + 3600;

const day = (year, month, date) => calendar.at(year, month, date);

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

test("the inclusive end uses local midnight even on a short or long day", () => {
  const provider = { calendar, identity: "real" };

  for (const [date, hours] of [
    ["2026-03-29", 23],
    ["2026-10-25", 25],
  ]) {
    const { range } = customRange(provider, date, date);

    assert.equal(range.identity, provider.identity);
    assert.equal(range.start, range.through);
    assert.equal(range.end - range.start, hours * 3600);
    assert.equal(reportBounds(calendar, "custom", range), range);
  }
});

test("invalid endpoints and reversed bounds point to the field that needs correction", () => {
  const first = "2024-03-01";
  const last = "2024-03-10";

  assert.deepEqual(customRange({ calendar }, "", last).problem, { index: 0 });
  assert.equal(customRange({ calendar }, first, "2024-02-31").problem.index, 1);
  assert.deepEqual(customRange({ calendar }, last, first).problem, { index: 1, reversed: true });
});
