import assert from "node:assert/strict";
import test from "node:test";
import { createGameTimeService } from "../../../../scripts/domains/calendar/game-time-service.js";
import {
  scheduleSource,
  CALENDAR_PROVIDERS,
} from "../../../../scripts/infrastructure/systems/calendar/providers.js";
import { rebornProvider } from "../../../../scripts/infrastructure/foundry/calendar/reborn-provider.js";

const PACKAGE = "foundryvtt-simple-calendar-reborn";
const DAY = 20 * 50 * 30;
const NOW = 3 * DAY + 2 * 50 * 30 + 7 * 30 + 11;

function config() {
  return {
    id: "lunar",
    name: "Lunar calendar",
    general: { gameWorldTimeIntegration: "mixed" },
    time: { hoursInDay: 20, minutesInHour: 50, secondsInMinute: 30 },
    year: { yearZero: 100 },
    months: ["Light", "Feast", "Dark"].map((name, index) => ({
      name,
      abbreviation: name[0],
      intercalary: index === 1,
      numberOfDays: index === 1 ? 1 : 3,
      numberOfLeapYearDays: index === 1 ? 1 : 3,
    })),
    weekdays: ["A", "B", "C"].map((name) => ({ name })),
  };
}

function timestampToDate(time, calendarId) {
  assert.equal(calendarId, "lunar");

  const days = Math.floor(time / DAY);
  const position = days % 7;
  const month = position < 3 ? 0 : position === 3 ? 1 : 2;

  return {
    year: 100 + Math.floor(days / 7),
    month,
    day: position - [0, 3, 4][month],
    dayOfTheWeek: days % 3,
    hour: Math.floor((time % DAY) / 1500),
    minute: Math.floor((time % 1500) / 30),
    second: time % 30,
  };
}

function dateToTimestamp({ year, month, day, hour, minute, seconds }, calendarId) {
  assert.equal(calendarId, "lunar");
  assert.deepEqual([day, hour, minute, seconds], [0, 0, 0, 0]);

  return ((year - 100) * 7 + [0, 3, 4][month]) * DAY;
}

function fixture(t) {
  const calendar = config();
  const module = { active: true, version: "2.6.1" };
  const permissions = { viewCalendar: { player: true } };
  const api = {
    getCurrentCalendar: () => calendar,
    timestamp: () => NOW,
    formatTimestamp: (seconds, pattern, calendarId) => {
      assert.deepEqual([seconds, pattern, calendarId], [NOW, "", "lunar"]);

      return { date: "Feast", time: "02:07:11" };
    },
    timestampToDate,
    dateToTimestamp,
  };

  globalThis.SimpleCalendar = { api };
  globalThis.game = {
    modules: new Map([[PACKAGE, module]]),
    time: { worldTime: NOW },
    settings: { get: () => ({ permissions }) },
    i18n: { localize: (key) => key },
    system: { id: "other" },
  };
  t.after(() => {
    delete globalThis.game;
    delete globalThis.SimpleCalendar;
  });

  return { api, calendar, module, permissions };
}

test("Reborn checks the active package, clock mode, player visibility and synchronization", (t) => {
  const { module, api, calendar, permissions } = fixture(t);

  assert.equal(rebornProvider.isAvailable(), true);
  module.version = "2.6.0";
  assert.equal(rebornProvider.capture(NOW), null);
  module.version = "2.10.0";
  assert.equal(rebornProvider.isAvailable(), true);
  module.active = false;
  assert.equal(rebornProvider.isAvailable(), false);
  module.active = true;
  permissions.viewCalendar.player = false;
  assert.equal(rebornProvider.capture(NOW), null);
  permissions.viewCalendar.player = true;
  for (const mode of ["none", "other", undefined]) {
    calendar.general.gameWorldTimeIntegration = mode;
    assert.equal(rebornProvider.isAvailable(), false);
  }
  for (const mode of ["self", "third-party", "mixed"]) {
    calendar.general.gameWorldTimeIntegration = mode;
    assert.equal(rebornProvider.isAvailable(), true);
    assert.equal(rebornProvider.capture(NOW + 1), null);
  }
  delete api.timestamp;
  assert.equal(rebornProvider.isAvailable(), false);
});

test("Reborn reads zero-based intercalary dates and custom clock units by active ID", (t) => {
  fixture(t);

  const calendar = rebornProvider.reportingCalendar();

  assert.deepEqual(calendar.clock, { day: DAY, hour: 1500, minute: 30 });
  assert.deepEqual(calendar.parts(NOW), { year: 100, month: 2, day: 1, weekday: 0 });
  assert.equal(calendar.at(100, 2, 1), 3 * DAY);
  assert.equal(calendar.at(100, 3, 3), 6 * DAY);
  assert.equal(calendar.addDays(7 * DAY, -1), 6 * DAY);
  assert.deepEqual(calendar.months(100), ["Light", "Feast", "Dark"]);
  assert.deepEqual(calendar.weekdays, ["A", "B", "C"]);
  assert.equal(calendar.shortMonth(2), "F");
  assert.equal(calendar.eventTime({ gameTime: { worldSeconds: 0 } }), 0);
  assert.equal(calendar.now(), NOW);
});

test("Reborn keeps the schedule across renames and rejects changed epochs and lengths", (t) => {
  const { calendar } = fixture(t);
  const service = createGameTimeService(CALENDAR_PROVIDERS, {
    selection: () => "automatic",
    worldTime: () => NOW,
  });
  const timer = service.scheduleCalendar();

  assert.equal(scheduleSource({ timer }).calendarId, "lunar");
  assert.equal(scheduleSource({ timer }).tracked, false);
  calendar.name = "Changed";
  assert.equal(service.scheduleCalendar().key, timer.key);
  calendar.months[2].numberOfLeapYearDays++;
  assert.notEqual(service.scheduleCalendar().key, timer.key);
  calendar.months[2].numberOfLeapYearDays--;
  calendar.year.yearZero++;
  assert.notEqual(service.scheduleCalendar().key, timer.key);
  assert.equal(
    service.historyCalendar({ providerId: rebornProvider.id, calendarId: "other" }),
    undefined,
  );
});

test("Missing or inconsistent date math leaves Reborn capture available", (t) => {
  const { api, calendar } = fixture(t);
  const service = createGameTimeService(CALENDAR_PROVIDERS, {
    selection: () => rebornProvider.id,
    worldTime: () => NOW,
  });

  calendar.months[0].numericRepresentationOffset = 3;
  assert.equal(service.scheduleCalendar(), null);
  calendar.months[0].numericRepresentationOffset = 0;
  calendar.months[0].name = "dark";
  assert.equal(service.scheduleCalendar(), null);
  calendar.months[0].name = "Light";
  api.dateToTimestamp = () => 0;
  assert.equal(service.reportingCalendar().calendar, undefined);
  delete api.dateToTimestamp;
  assert.equal(service.scheduleCalendar(), null);
  assert.equal(service.capture().display, "Feast 02:07:11");
  delete api.formatTimestamp;
  assert.equal(service.capture(), null);
});
