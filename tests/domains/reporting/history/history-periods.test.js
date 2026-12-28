import assert from "node:assert/strict";
import { test } from "node:test";
import { orderHistory } from "../../../../scripts/domains/reporting/history/history-order-core.js";
import { historyPeriods } from "../../../../scripts/domains/reporting/history/history-periods-core.js";
import { realCalendar } from "../../../../scripts/infrastructure/foundry/calendar/real-calendar.js";

function card(id, timestamp, worldSeconds, calendarId = "moon", providerId = "world:test") {
  const gameTime = { worldSeconds, calendarId, providerId };
  const events = [{ type: "created", timestamp, gameTime }];

  return { id, invoices: [{ history: { version: 1, events } }] };
}

const ids = (groups) => groups.map(({ rows }) => rows.map(({ entry }) => entry.id));

test("local weeks cross years, while day and month change at local midnight", () => {
  const calendar = realCalendar("en");
  const entries = [
    card("before", new Date(2024, 11, 31, 23, 59).getTime()),
    card("after", new Date(2025, 0, 1).getTime()),
    card("sunday", new Date(2024, 11, 29).getTime()),
    { id: "missing", invoices: [] },
  ];
  const { shown } = orderHistory(entries, "real");
  const groups = (unit) => ids(historyPeriods(shown, "real", unit, () => calendar));

  assert.deepEqual(groups("week"), [["after", "before"], ["sunday"], ["missing"]]);
  assert.deepEqual(groups("month"), [["after"], ["before", "sunday"], ["missing"]]);
  assert.deepEqual(groups("day"), [["after"], ["before"], ["sunday"], ["missing"]]);
  assert.deepEqual(groups("none"), [["after", "before", "sunday", "missing"]]);
});

function mixedMonths(oldestFirst) {
  const entries = [
    card("older", 1, 0),
    card("newer", 2, 0),
    card("next", 3, 10),
    card("other", 4, 2, "sun"),
    card("provider", 5, 1, "moon", "world:other"),
    card("unknown", 6, 12, "lost"),
    card("missing", 7),
  ];
  const { shown, excluded } = orderHistory(entries, "game", oldestFirst);
  const calendar = {
    months: () => ["Frost", "Bloom"],
    parts: (time) => ({ year: 1, month: 1 + Math.floor(time / 10), day: 1 + (time % 10) }),
    at: (year, month, day) => (month - 1) * 10 + day - 1,
  };
  const groups = historyPeriods(
    shown,
    "game",
    "month",
    ({ calendarId }) => (calendarId === "lost" ? null : calendar),
    oldestFirst,
  );

  assert.equal(excluded, 1);

  return groups;
}

test("game periods preserve ties and isolate calendars, providers and unavailable dates", () => {
  const groups = mixedMonths(false);

  assert.deepEqual(ids(groups), [
    ["next"],
    ["other"],
    ["provider"],
    ["newer", "older"],
    ["unknown"],
  ]);
  assert.equal(groups.at(-1).period, null);
  assert.deepEqual(ids(mixedMonths(true)), [
    ["older", "newer"],
    ["provider"],
    ["other"],
    ["next"],
    ["unknown"],
  ]);
  assert.deepEqual(historyPeriods([], "game", "month"), []);
});

test("game weeks use provider length and retain unrenderable periods at the end", () => {
  const { shown } = orderHistory(
    [card("lost", 1, 10), card("last", 2, 4), card("first", 3, 0)],
    "game",
  );
  const calendar = {
    weekLength: 5,
    parts: (time) => ({ year: 1, month: 1, day: time + 1, weekday: time % 5 }),
    at: (year, month, day) => day - 1,
    months: () => ["Bloom"],
    addDays: (time, days) => {
      if (time + days > 12) throw new RangeError();

      return time + days;
    },
  };
  const groups = historyPeriods(shown, "game", "week", () => calendar);

  assert.deepEqual(ids(groups), [["last", "first"], ["lost"]]);
  assert.equal(groups[0].last.day, 5);
  assert.equal(groups[1].period, null);
});
