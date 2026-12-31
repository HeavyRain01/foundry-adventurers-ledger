import assert from "node:assert/strict";
import test from "node:test";
import { MODULE_ID } from "../../../../scripts/core/identity.js";
import {
  CALENDAR_PROVIDERS,
  scheduleSource,
} from "../../../../scripts/infrastructure/systems/calendar/providers.js";

function world(t, system) {
  globalThis.game = { system, modules: new Map(), time: {}, i18n: { localize: (key) => key } };
  t.after(() => {
    delete globalThis.game;
    delete globalThis.CONFIG;
  });

  return globalThis.game;
}

test("automatic priority preserves the built-in IDs and unknown systems have no native clock", (t) => {
  world(t, { id: "other", version: "6.1.2" });
  assert.deepEqual(
    CALENDAR_PROVIDERS.map(({ id }) => id),
    ["calendaria", "simple-calendar-reborn", "dnd5e", "pf2e", "sf2e", "world-calendar"].map(
      (id) => MODULE_ID + ":" + id,
    ),
  );
  for (const provider of CALENDAR_PROVIDERS) {
    assert.equal(provider.isAvailable(), false);
    assert.equal(provider.capture(0), null);
  }
});

test("dnd5e snapshots use the effective calendar when the configured one differs", (t) => {
  const game = world(t, { id: "dnd5e", version: "6.1.2" });
  const provider = CALENDAR_PROVIDERS.find(({ id }) => id === MODULE_ID + ":dnd5e");
  const calendars = [{ value: "standard", config: { name: "Standard" } }];

  globalThis.CONFIG = { DND5E: { calendar: { calendars } } };
  game.settings = { get: () => "standard" };
  game.time.calendar = {
    constructor: { formatMonthDayYear() {} },
    name: "Standard",
    format: () => "date",
  };
  assert.equal(provider.capture(10).calendarId, "standard");
  game.time.calendar.name = "Alternate";
  assert.equal(provider.capture(10).calendarId, "Alternate");
  game.system.version = "6.10.0";
  assert.equal(provider.isAvailable(), true);
  game.system.version = "6.1.1";
  assert.equal(provider.isAvailable(), false);
  assert.equal(provider.capture(10), null);
});

test("PF2e requires a supported system with a valid world clock", (t) => {
  const game = world(t, { id: "pf2e", version: "8.6.1" });
  const provider = CALENDAR_PROVIDERS.find(({ id }) => id === MODULE_ID + ":pf2e");

  assert.equal(provider.isAvailable(), false);
  game.pf2e = { worldClock: { worldTime: { isValid: false } } };
  assert.equal(provider.capture(0), null);
  game.pf2e.worldClock.worldTime.isValid = true;
  assert.equal(provider.isAvailable(), true);
  game.system.version = "8.6.0";
  assert.equal(provider.isAvailable(), false);
});

for (const [id, version, theme] of [
  ["pf2e", "8.6.1", "AR"],
  ["pf2e", "8.7.2", "AR"],
  ["sf2e", "1.7.2", "AG"],
  ["sf2e", "1.10.0", "AG"],
]) {
  test(id + " " + version + " isolates its epoch, display and scheduling identity", (t) => {
    const game = world(t, { id, version });
    const provider = CALENDAR_PROVIDERS.find((entry) => entry.id === MODULE_ID + ":" + id);
    const origin = Date.UTC(2020, 1, 29, 1);
    const clock = {
      worldTime: { isValid: true },
      worldCreatedOn: { toMillis: () => origin },
      dateTheme: theme,
      dateAsString: "Leap day",
      timeAsString: "01:00",
    };

    game.pf2e = { worldClock: clock };
    game.i18n.format = (key, values) => key + " " + values.theme;
    globalThis.CONFIG = { PF2E: { worldClock: { [theme]: { yearOffset: 4 } } } };
    assert.deepEqual(
      CALENDAR_PROVIDERS.filter((entry) => entry.isAvailable()),
      [provider],
    );
    assert.equal(provider.capture(0).display, "Leap day 01:00");

    const calendar = provider.reportingCalendar();

    assert.equal(calendar.identity, [theme, origin, 4].join(":"));
    assert.equal(calendar.at(2024, 2, 29), -3600);
    assert.equal(calendar.parts(0).year, 2024);
    assert.equal(calendar.clock.minute, 60);
    delete clock.worldCreatedOn;
    assert.equal(provider.reportingCalendar(), undefined);
    game.system.version = "0.0.0";
    assert.equal(provider.capture(0), null);
  });
}

test("schedule details keep the original provider and calendar when its clock is absent", (t) => {
  world(t, { id: "other" });

  const saved = (id) => scheduleSource({ timer: { key: JSON.stringify([id, "original"]) } });

  for (const [id, label] of [
    ["calendaria", "CalendariaProvider"],
    ["simple-calendar-reborn", "RebornProvider"],
    ["world-calendar", "FoundryWorldProvider"],
    ["dnd5e", "DnDCalendarProvider"],
    ["pf2e", "PF2eClockProvider"],
    ["sf2e", "SF2eClockProvider"],
  ]) {
    assert.deepEqual(saved(MODULE_ID + ":" + id), {
      label: "INVOICES." + label,
      calendarId: "original",
      tracked: id === "calendaria",
    });
  }
  assert.equal(saved("custom:moon").label, "moon");
  assert.equal(scheduleSource({}).label, undefined);
  assert.deepEqual(scheduleSource({ trigger: { calendarId: "old" } }), {
    label: "INVOICES.CalendariaProvider",
    calendarId: "old",
    tracked: true,
  });
});
