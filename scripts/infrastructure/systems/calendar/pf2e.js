import { LOCALE_PREFIX, MODULE_ID } from "../../../core/identity.js";
import { gregorianCalendar } from "../../../domains/calendar/gregorian-core.js";
import { worldEventSeconds } from "../../../domains/calendar/game-time-core.js";
import { supportsSystem } from "../compatibility.js";

function capture(clock, themeKey) {
  if (!clock?.worldTime?.isValid) return null;

  return {
    calendarId: clock.dateTheme,
    calendarLabel: game.i18n.format(themeKey, { theme: clock.dateTheme }),
    display: `${clock.dateAsString} ${clock.timeAsString}`,
  };
}

function calendar(clock) {
  const origin = clock?.worldCreatedOn?.toMillis();
  const themes = globalThis.CONFIG?.PF2E?.worldClock;
  const theme = themes?.[clock?.dateTheme];

  if (!clock?.worldTime?.isValid || !Number.isFinite(origin) || !theme) return;

  const offset = theme?.yearOffset ?? 0;
  const monthLabel = (name) => {
    const key =
      theme?.Months?.[name] ??
      (["IC", "AG"].includes(clock.dateTheme) && themes.AR?.Months?.[name]);

    return key && game.i18n.localize(key);
  };
  const weekdayLabel = (name) => {
    const key = theme?.Weekdays?.[name];

    return key && game.i18n.localize(key);
  };

  return {
    ...gregorianCalendar(game.i18n.lang, { origin, offset, utc: true, monthLabel, weekdayLabel }),
    identity: [clock.dateTheme, origin, offset].join(":"),
    label: game.i18n.localize("PF2E.SETTINGS.WorldClock.DateThemes." + clock.dateTheme),
    now: () => game.time.worldTime,
    eventTime: worldEventSeconds,
  };
}

// Both systems expose the clock under game.pf2e, but own distinct saved identities.
function clockProvider(systemId, label) {
  function clock() {
    if (supportsSystem(systemId)) return game.pf2e?.worldClock;
  }

  return Object.freeze({
    id: MODULE_ID + ":" + systemId,
    label: () => game.i18n.localize(LOCALE_PREFIX + "." + label + "ClockProvider"),
    isAvailable: () => Boolean(clock()?.worldTime?.isValid),
    capture: () => capture(clock(), LOCALE_PREFIX + "." + label + "ClockTheme"),
    reportingCalendar: () => calendar(clock()),
  });
}

export const pf2eProvider = clockProvider("pf2e", "PF2e");

export const sf2eProvider = clockProvider("sf2e", "SF2e");
