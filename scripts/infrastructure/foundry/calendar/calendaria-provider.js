import { LOCALE_PREFIX, MODULE_ID } from "../../../core/identity.js";
import { worldCalendar } from "./world-calendar.js";

export const CALENDARIA_PROVIDER_ID = MODULE_ID + ":calendaria";

const MIN_CALENDARIA_VERSION = "1.4.11";

export function calendariaAPI() {
  const module = game.modules.get("calendaria");

  if (!module?.active) return undefined;

  const { version } = module;

  if (
    version === MIN_CALENDARIA_VERSION ||
    foundry.utils.isNewerVersion(version, MIN_CALENDARIA_VERSION)
  )
    return globalThis.CALENDARIA?.api;
}

export function calendariaCapture(worldSeconds) {
  const api = calendariaAPI();
  const calendar = api?.getActiveCalendar();
  const date = calendar && api.timestampToDate(worldSeconds);

  if (!date || !calendar.metadata?.id) return null;

  const formattedDate = api.formatDate(date);
  const { hour, minute, second } = calendar.timeToComponents(worldSeconds);

  if (!formattedDate || ![hour, minute, second].every(Number.isFinite)) return null;

  const time = [hour, minute, second].map((unit) => String(unit).padStart(2, "0")).join(":");

  return {
    calendarId: calendar.metadata.id,
    calendarLabel: game.i18n.localize(calendar.name || calendar.metadata.id),
    display: `${formattedDate} ${time}`,
  };
}

export const calendariaProvider = Object.freeze({
  id: CALENDARIA_PROVIDER_ID,
  label: () => game.i18n.localize(LOCALE_PREFIX + ".CalendariaProvider"),
  isAvailable: () => Boolean(calendariaAPI()?.getActiveCalendar()),
  capture: calendariaCapture,
  reportingCalendar: () => worldCalendar(calendariaAPI().getActiveCalendar(), calendariaAPI()),
});
