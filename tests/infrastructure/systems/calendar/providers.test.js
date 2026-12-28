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
    ["calendaria", "dnd5e", "pf2e"].map((id) => MODULE_ID + ":" + id),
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

test("schedule details keep the original provider and calendar when its clock is absent", (t) => {
  world(t, { id: "other" });

  const saved = (id) => scheduleSource({ timer: { key: JSON.stringify([id, "original"]) } });

  for (const [id, label] of [
    ["calendaria", "CalendariaProvider"],
    ["dnd5e", "DnDCalendarProvider"],
    ["pf2e", "PF2eClockProvider"],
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
