import test from "node:test";
import assert from "node:assert/strict";
import { createGameTimeService } from "../../../../scripts/domains/calendar/game-time-service.js";
import { parseDate } from "../../../../scripts/domains/calendar/dates-core.js";
import { finalInstallment } from "../../../../scripts/domains/scheduling/installments-core.js";
import { nextDue } from "../../../../scripts/domains/scheduling/recurrence-core.js";
import {
  CALENDAR_PROVIDERS,
  scheduleSource,
} from "../../../../scripts/infrastructure/systems/calendar/providers.js";

const MINI = "wgtgm-mini-calendar";
const SIMPLE = "simple-timekeeping";
const PROVIDER = "adventurers-ledger:world-calendar";
const DAY = 20 * 60 * 60;

function fixture(t, moduleId = SIMPLE) {
  const module = { active: true, version: moduleId === MINI ? "11.0.2" : "3.1.0" };
  const settings = {
    configuration: { playerAccess: "full", playerTimeDetail: "exact", playerDateDetail: "exact" },
  };
  const calendar = festivalClock(moduleId === MINI);
  const modules = new Map([[moduleId, module]]);
  const service = createGameTimeService(CALENDAR_PROVIDERS, {
    selection: () => PROVIDER,
    worldTime: () => globalThis.game.time.worldTime,
  });

  globalThis.game = {
    system: { id: "other" },
    time: { calendar, worldTime: 3 * DAY + 3672 },
    modules,
    i18n: { localize: (key) => key },
    settings: { get: (id, key) => settings[key] },
  };
  t.after(() => delete globalThis.game);

  return { service, module, settings, calendar };
}

// A festival adds one day and one month to every second year.
function festivalClock(mini) {
  const firstYear = mini ? 400 : 0;
  const epoch = mini ? 3600 : 0;
  const first = (year) =>
    ((year - firstYear) * 6 + Math.floor((year - firstYear) / 2)) * DAY - epoch;

  return {
    id: "island",
    name: "Island",
    years: { yearZero: firstYear, leapYear: { leapInterval: 2 } },
    days: {
      hoursPerDay: 20,
      minutesPerHour: 60,
      secondsPerMinute: 60,
      values: [{ name: "A" }, { name: "B" }, { name: "C" }],
    },
    months: {
      values: [
        { name: "Sun", days: 3 },
        { name: "Festival", days: 0, leapDays: 1, intercalary: true },
        { name: "Rain", days: 3 },
      ],
    },
    isLeapYear: (year) => year % 2 === (mini ? 1 : 0),
    componentsToTime: ({ year }) => first(year),
    timeToComponents: (seconds) => festivalDate(seconds, { mini, first, epoch, firstYear }),
  };
}

function festivalDate(seconds, { mini, first, epoch, firstYear }) {
  const current = Math.floor((seconds + epoch) / DAY);
  const year = firstYear + 2 * Math.floor(current / 13) + (current % 13 >= 6 ? 1 : 0);
  const elapsed = seconds - first(year);
  const day = Math.floor(elapsed / DAY);
  const leap = (year - firstYear) % 2 === 1;
  const month = day < 3 ? 0 : leap && day === 3 ? 1 : 2;
  const dayOfMonth = day - [0, 3, leap ? 4 : 3][month];

  return {
    year,
    month,
    dayOfMonth,
    day: mini ? dayOfMonth : day,
    dayOfWeek: dayOfMonth,
    hour: Math.floor((elapsed % DAY) / 3600),
    minute: Math.floor((elapsed % 3600) / 60),
    second: elapsed % 60,
  };
}

for (const [moduleId, older, newer] of [
  [MINI, "11.0.1", "11.10.0"],
  [SIMPLE, "3.0.9", "3.2.0"],
]) {
  test(
    moduleId + " preserves explicit selection and does not displace a registered automatic source",
    (t) => {
      const { service, module } = fixture(t, moduleId);
      const auto = createGameTimeService(CALENDAR_PROVIDERS, {
        selection: () => "automatic",
        worldTime: () => 0,
      });

      auto.register({
        id: "external:moon",
        label: "Moon",
        capture: () => ({ calendarId: "moon", calendarLabel: "Moon", display: "Today" }),
      });
      assert.equal(auto.capture().providerId, "external:moon");
      assert.equal(service.capture().providerId, PROVIDER);
      module.version = older;
      assert.equal(service.capture(), null);
      module.version = newer;
      assert.equal(service.capture().providerId, PROVIDER);
      module.active = false;
      assert.equal(service.capture(), null);
    },
  );
}

test("Foundry dates omit a missing festival and restore it during a leap year", (t) => {
  const { service } = fixture(t);
  const calendar = service.scheduleCalendar();

  assert.equal(service.capture().display, "1 Rain 1 01:01:12");
  assert.deepEqual(calendar.months(1), ["Sun", "Rain"]);
  assert.deepEqual(calendar.months(2), ["Sun", "Festival", "Rain"]);
  assert.equal(calendar.at(2, 3, 1), 10 * DAY);
  assert.equal(parseDate(calendar, "1 Festival 1"), undefined);
  assert.equal(parseDate(calendar, "1 Festival 2"), 9 * DAY);
  assert.equal(calendar.clock.day, DAY);
  assert.equal(scheduleSource({ timer: calendar }).calendarId, SIMPLE + ":island");
  assert.equal(
    finalInstallment(calendar, { kind: "monthly", anchor: 1, offset: 0 }, 0, 3 * DAY, 5),
    10 * DAY,
  );
});

test("Mini Calendar applies an epoch once and preserves the source across renaming", (t) => {
  const { service, calendar } = fixture(t, MINI);
  const saved = service.capture();
  const clock = service.scheduleCalendar();

  assert.equal(saved.display, "1 Rain 400 02:01:12");
  assert.equal(clock.at(400, 2, 1), 3 * DAY - 3600);
  calendar.name = "Changed";
  assert.equal(service.scheduleCalendar().key, clock.key);
  calendar.years.firstWeekday = 1;
  assert.notEqual(service.scheduleCalendar().key, clock.key);
  calendar.id = "another";
  assert.equal(service.historyCalendar(saved), undefined);
});

test("Exact dates stay private when a module hides them or both replace the calendar", (t) => {
  const { service, settings } = fixture(t);

  for (const key of ["playerAccess", "playerTimeDetail", "playerDateDetail"]) {
    const original = settings.configuration[key];

    settings.configuration[key] = key === "playerAccess" ? "none" : "partial";
    assert.equal(service.capture(), null);
    settings.configuration[key] = original;
  }
  globalThis.game.modules.set(MINI, { active: true, version: "11.0.2" });
  assert.equal(service.capture(), null);
  globalThis.game.modules.delete(SIMPLE);
  settings.hideCalendarFromPlayer = true;
  assert.equal(service.capture(), null);
  settings.hideCalendarFromPlayer = false;
  settings.hideHudFromPlayer = true;
  assert.equal(service.capture(), null);
});

test("Unreliable world arithmetic never enables delivery", (t) => {
  const { service, calendar } = fixture(t);

  calendar.componentsToTime = () => 123;
  assert.equal(service.scheduleCalendar(), null);
  delete calendar.componentsToTime;
  assert.equal(service.reportingCalendar().calendar, undefined);
  assert.ok(service.capture());
  delete calendar.timeToComponents;
  assert.equal(service.capture(), null);
});

test("Repeated weekdays follow the calendar across a festival that resets the week", (t) => {
  const { service } = fixture(t);
  const clock = service.scheduleCalendar();
  const rule = { kind: "weekdays", weekdays: [2], offset: 0 };

  assert.equal(nextDue(clock, rule, 8 * DAY), 12 * DAY);
  assert.equal(finalInstallment(clock, rule, 5 * DAY, 8 * DAY, 3), 12 * DAY);
});
