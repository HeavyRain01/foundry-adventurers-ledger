import { LOCALE_PREFIX, MODULE_ID } from "../../../core/identity.js";
import { meetsMinimum, REBORN_MINIMUM } from "../../systems/compatibility.js";
import { calendarId } from "./world-calendar.js";
import { rebornCalendar } from "./reborn-calendar.js";

const PACKAGE_ID = "foundryvtt-simple-calendar-reborn";
const LINKED_MODES = Object.freeze(["mixed", "self", "third-party"]);

function linkedCalendar(seconds) {
  const module = game.modules.get(PACKAGE_ID);

  if (!module?.active || !meetsMinimum(module.version, REBORN_MINIMUM)) return null;

  const api = globalThis.SimpleCalendar?.api;
  const calendar = api?.getCurrentCalendar?.();

  if (!calendar?.id || !calendar.name || typeof api.formatTimestamp !== "function") return null;
  if (!LINKED_MODES.includes(calendar.general?.gameWorldTimeIntegration)) return null;

  // A GM's snapshot can be read by any recipient. Respect restricted calendar visibility.
  const permissions = game.settings.get(PACKAGE_ID, "global-configuration")?.permissions;

  if (permissions?.viewCalendar?.player === false) return null;
  if (!Number.isFinite(seconds) || api.timestamp?.(calendar.id) !== Math.floor(seconds))
    return null;

  return { api, calendar };
}

function capture(seconds) {
  const source = linkedCalendar(seconds);

  if (!source) return null;

  const { api, calendar } = source;
  const formatted = api.formatTimestamp(Math.floor(seconds), "", calendar.id);

  if (!formatted?.date || !formatted.time) return null;

  return {
    calendarId: calendar.id,
    calendarLabel: calendar.name,
    display: formatted.date + " " + formatted.time,
  };
}

export const rebornProvider = Object.freeze({
  id: MODULE_ID + ":simple-calendar-reborn",
  label: () => game.i18n.localize(LOCALE_PREFIX + ".RebornProvider"),
  isAvailable: () => Boolean(linkedCalendar(game.time?.worldTime)),
  calendarId,
  capture,
  reportingCalendar() {
    const source = linkedCalendar(game.time.worldTime);

    if (source) return rebornCalendar(source.api, source.calendar);
  },
});
