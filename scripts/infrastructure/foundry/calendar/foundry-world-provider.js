import { LOCALE_PREFIX, MODULE_ID } from "../../../core/identity.js";
import {
  meetsMinimum,
  WORLD_CALENDAR_MINIMUM,
  WORLD_CALENDAR_MODULE,
} from "../../systems/compatibility.js";
import { calendarId } from "./world-calendar.js";
import { extensionCalendar } from "./foundry-world-dates.js";

const { TIMEKEEPING, MINI } = WORLD_CALENDAR_MODULE;

// Snapshots are shared with recipients. A GM's ability to see the clock does
// not imply that a player can see its exact date and time.
function visible(moduleId) {
  const setting = (key) => game.settings.get(moduleId, key);

  if (moduleId === MINI) return !setting("hideCalendarFromPlayer") && !setting("hideHudFromPlayer");

  const config = setting("configuration");

  return (
    config &&
    config.playerAccess !== "none" &&
    (config.playerDateDetail ?? "exact") === "exact" &&
    (config.playerTimeDetail ?? "exact") === "exact"
  );
}

export function calendarExtension() {
  const active = [TIMEKEEPING, MINI].filter((moduleId) => game.modules?.get(moduleId)?.active);

  if (!active.length) return undefined;
  // Both replace the same CalendarData class. Do not guess which conventions won.
  if (active.length !== 1) return null;

  const [moduleId] = active;
  const module = game.modules.get(moduleId);

  if (!meetsMinimum(module.version, WORLD_CALENDAR_MINIMUM[moduleId]) || !visible(moduleId))
    return null;

  // Timekeeping numbers its visible years from one. Mini already includes
  // year zero and any synchronized system epoch in the public components.
  return { moduleId, yearOffset: moduleId === TIMEKEEPING ? 1 : 0 };
}

function source() {
  const extension = calendarExtension();
  const calendar = game.time?.calendar;

  if (!extension || !calendar?.name || typeof calendar.timeToComponents !== "function") return;

  const key = calendar.id || globalThis.CONFIG?.time?.worldCalendarConfig?.id || calendar.name;
  const sourceId = extension.moduleId + ":" + key;

  return { ...extension, calendar, sourceId };
}

function capture(seconds) {
  const active = source();

  if (!active || !Number.isFinite(seconds)) return null;

  const { calendar, yearOffset, sourceId } = active;
  const date = calendar.timeToComponents(Math.floor(seconds));
  const month = calendar.months?.values?.[date?.month];
  const clock = [date?.hour, date?.minute, date?.second];

  if (
    !month?.name ||
    !Number.isSafeInteger(date.year) ||
    !Number.isSafeInteger(date.dayOfMonth) ||
    date.dayOfMonth < 0 ||
    !clock.every((unit) => Number.isSafeInteger(unit) && unit >= 0)
  )
    return null;

  const time = clock.map((unit) => String(unit).padStart(2, "0")).join(":");
  const name = game.i18n.localize(month.name);

  return {
    calendarId: sourceId,
    calendarLabel: game.i18n.localize(calendar.name),
    display: [date.dayOfMonth + 1, name, date.year + yearOffset, time].join(" "),
  };
}

export const foundryWorldProvider = Object.freeze({
  id: MODULE_ID + ":world-calendar",
  label: () => game.i18n.localize(LOCALE_PREFIX + ".FoundryWorldProvider"),
  automatic: false,
  calendarId,
  isAvailable: () => Boolean(capture(game.time?.worldTime)),
  capture,
  reportingCalendar: () => extensionCalendar(source()),
});
