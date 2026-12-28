import { LOCALE_PREFIX, MODULE_ID } from "../../../core/identity.js";
import { gregorianCalendar } from "../../../domains/calendar/gregorian-core.js";
import { worldEventSeconds } from "../../../domains/calendar/game-time-core.js";

const SYSTEM_ID = "pf2e";
const SUPPORTED_VERSION = "8.6.1";
const PROVIDER_ID = MODULE_ID + ":" + SYSTEM_ID;

function pf2eClock() {
  if (game.system.id === SYSTEM_ID && game.system.version === SUPPORTED_VERSION)
    return game.pf2e?.worldClock;
}

function pf2eCapture() {
  const clock = pf2eClock();

  if (!clock?.worldTime?.isValid) return null;

  return {
    calendarId: clock.dateTheme,
    calendarLabel: game.i18n.format(`${LOCALE_PREFIX}.PF2eClockTheme`, { theme: clock.dateTheme }),
    display: `${clock.dateAsString} ${clock.timeAsString}`,
  };
}

function pf2eCalendar() {
  const clock = pf2eClock();
  const origin = clock.worldCreatedOn.toMillis();
  const theme = CONFIG.PF2E.worldClock[clock.dateTheme];
  const offset = theme?.yearOffset ?? 0;
  const monthLabel = (name) => {
    const key =
      theme?.Months?.[name] ??
      (["IC", "AG"].includes(clock.dateTheme) && CONFIG.PF2E.worldClock.AR.Months[name]);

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

export const pf2eProvider = Object.freeze({
  id: PROVIDER_ID,
  label: () => game.i18n.localize(LOCALE_PREFIX + ".PF2eClockProvider"),
  isAvailable: () => Boolean(pf2eClock()?.worldTime?.isValid),
  capture: pf2eCapture,
  reportingCalendar: pf2eCalendar,
});
