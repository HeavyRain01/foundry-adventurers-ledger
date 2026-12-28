import { nextDue } from "../../../scripts/domains/scheduling/recurrence-core.js";
import test from "node:test";
import assert from "node:assert/strict";
import { gregorianCalendar } from "../../../scripts/domains/calendar/gregorian-core.js";
import {
  resolveSchedule,
  nextInstallment,
} from "../../../scripts/domains/scheduling/schedule-core.js";

const calendar = { ...gregorianCalendar("en", { utc: true }), key: "test-world", now: () => 0 };
const date = (year, month, day) => calendar.at(year, month, day);
const morning = 9 * 3600 + 15 * 60;

function planned(preset, first, second, interpretation) {
  return resolveSchedule(calendar, {
    mode: "repeat",
    key: calendar.key,
    preset,
    first,
    second,
    hour: 9,
    minute: 15,
    interpretation,
  });
}

function preview(schedule) {
  const { due, rule } = schedule;
  const next = nextDue(calendar, rule, due);

  return [due, next, nextDue(calendar, rule, next)];
}

test("hourly, daily, weekly and working days retain their wall-clock anchor", () => {
  const friday = date(2027, 3, 5);

  for (const [preset, offsets] of [
    ["hourly", [0, 3600, 7200]],
    ["daily", [0, 86400, 172800]],
    ["weekly", [0, 7 * 86400, 14 * 86400]],
    ["weekdays", [0, 3 * 86400, 4 * 86400]],
  ]) {
    assert.deepEqual(
      preview(planned(preset, friday)),
      offsets.map((seconds) => friday + morning + seconds),
    );
  }
});

const boundaries = [
  [
    "monthly",
    [
      [1, 30],
      [2, 29],
      [3, 30],
    ],
  ],
  [
    "monthEnd",
    [
      [1, 31],
      [2, 29],
      [3, 31],
    ],
  ],
  [
    "monthStart",
    [
      [2, 1],
      [3, 1],
      [4, 1],
    ],
  ],
];

test("calendar boundaries and day-of-month restore the anchor after February", () => {
  const start = date(2028, 1, 30);

  for (const [preset, expected] of boundaries)
    assert.deepEqual(
      preview(planned(preset, start)),
      expected.map(([month, day]) => date(2028, month, day) + morning),
    );
});
test("two Thursdays and ambiguous month ends retain the chosen interpretation", () => {
  const first = date(2027, 3, 4);

  assert.deepEqual(
    preview(planned("custom", first, date(2027, 3, 18))),
    [first, date(2027, 3, 18), date(2027, 4, 1)].map((time) => time + morning),
  );

  const jan = date(2027, 1, 31),
    feb = date(2027, 2, 28);

  assert.equal(preview(planned("custom", jan, feb, "interval"))[2], date(2027, 3, 28) + morning);
  assert.equal(preview(planned("custom", jan, feb, "monthEnd"))[2], date(2027, 3, 31) + morning);
  assert.equal(planned("custom", first, first).error, "InvalidScheduleDate");
});
test("a time jump advances directly to the next future occurrence", () => {
  const start = date(2026, 1, 31);
  const after = date(2300, 3, 1);
  const { due, rule } = planned("monthly", start);

  assert.equal(nextDue(calendar, rule, due, after), date(2300, 3, 31) + morning);
  assert.equal(nextDue(calendar, { kind: "once" }, due, after), null);
});
test("counted stays include check-in and keep the selected repeat hour after time jumps", () => {
  const first = date(2027, 4, 1);
  const world = { ...calendar, now: () => first + 16 * 3600 + 20 * 60 + 37 };
  const draft = {
    key: world.key,
    mode: "repeat",
    preset: "daily",
    startToday: true,
    followClock: true,
    repeatHour: 8,
    repeatMinute: 0,
    installments: 30,
  };
  const timer = resolveSchedule(world, draft);

  assert.equal(timer.due, world.now());
  assert.equal(nextInstallment(world, timer), date(2027, 4, 2) + 8 * 3600);
  assert.equal(timer.final, date(2027, 4, 30) + 8 * 3600);
  assert.equal(nextInstallment(world, timer, date(2027, 5, 2)), null);

  const single = resolveSchedule(world, { ...draft, installments: 1 });

  assert.equal(single.final, single.due);
  assert.equal(nextInstallment(world, single), null);

  const evening = resolveSchedule(world, { ...draft, repeatHour: 20, installments: null });

  assert.equal(evening.second, date(2027, 4, 2) + 20 * 3600);
  assert.equal(evening.final, undefined);
});
test("named weekdays work without a default working week and keep their stored identities", () => {
  const world = { ...calendar, workdays: [] };
  const first = date(2027, 4, 1);
  const draft = {
    mode: "repeat",
    key: world.key,
    preset: "weekdays",
    weekdays: [3, 2],
    startToday: false,
    first,
    hour: 16,
    minute: 20,
    repeatHour: 8,
    repeatMinute: 0,
    installments: 6,
  };
  const timer = resolveSchedule(world, draft);

  assert.deepEqual(timer.rule.weekdays, [2, 3]);
  assert.equal(timer.due, first + 16 * 3600 + 20 * 60);
  assert.equal(timer.second, date(2027, 4, 7) + 8 * 3600);
  assert.equal(timer.final, date(2027, 4, 21) + 8 * 3600);
  for (const weekdays of [[], [-1], [7]]) {
    assert.equal(resolveSchedule(world, { ...draft, weekdays }).error, "ChooseRepeatDay");
  }

  const oldRule = { kind: "weekdays", offset: morning };
  const friday = date(2027, 4, 2) + morning;

  assert.equal(nextDue(calendar, oldRule, friday), date(2027, 4, 5) + morning);
});
test("a monthly repeat on the first invoice's own day starts next month, retaining its anchor across leap day", () => {
  const world = { ...calendar, now: () => date(2028, 1, 31) + 9 * 3600 };
  const draft = {
    key: world.key,
    mode: "repeat",
    preset: "monthly",
    startToday: true,
    followClock: true,
    repeatHour: 18,
    repeatMinute: 0,
    installments: 3,
    monthDay: 31,
  };
  const timer = resolveSchedule(world, draft);

  assert.equal(timer.due, world.now());
  assert.equal(timer.second, date(2028, 2, 29) + 18 * 3600);
  assert.equal(timer.final, date(2028, 3, 31) + 18 * 3600);
  for (const monthDay of [0, 1.5, 32]) {
    assert.equal(resolveSchedule(world, { ...draft, monthDay }).error, "InvalidRepeatMonthDay");
  }
});
