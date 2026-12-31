import { LOCALE_PREFIX, MODULE_ID } from "../../../core/identity.js";
import { worldCalendar } from "../../foundry/calendar/world-calendar.js";
import {
  calendarExtension,
  foundryWorldProvider,
} from "../../foundry/calendar/foundry-world-provider.js";
import { supportsSystem } from "../compatibility.js";

const SYSTEM_ID = "dnd5e";
const PROVIDER_ID = MODULE_ID + ":" + SYSTEM_ID;

function dndCalendar() {
  if (!supportsSystem(SYSTEM_ID)) return null;

  const calendar = game.time.calendar;

  if (
    typeof calendar?.constructor.formatMonthDayYear === "function" &&
    calendarExtension() !== null
  )
    return calendar;

  return null;
}

function dndCapture(worldSeconds) {
  const calendar = dndCalendar();

  if (!calendar) return null;

  const date = calendar.format(worldSeconds, "formatMonthDayYear");
  const time = calendar.format(worldSeconds, "formatHoursMinutesSeconds");
  const configuredId = game.settings.get(SYSTEM_ID, "calendar");
  const configured = CONFIG.DND5E.calendar.calendars.find(({ value: key }) => key === configuredId);

  if (!date || !time) return null;

  return {
    calendarId: configured?.config.name === calendar.name ? configuredId : calendar.name,
    calendarLabel: game.i18n.localize(calendar.name),
    display: `${date} ${time}`,
  };
}

function reportingCalendar() {
  const calendar = dndCalendar();

  if (!calendar) return;
  if (!calendarExtension()) return worldCalendar(calendar);

  // Mini extends the system formatter but replaces its date arithmetic.
  const report = foundryWorldProvider.reportingCalendar();

  if (report) return { ...report, identity: calendar.metadata?.id ?? calendar.name };
}

export const dnd5eProvider = Object.freeze({
  id: PROVIDER_ID,
  label: () => game.i18n.localize(LOCALE_PREFIX + ".DnDCalendarProvider"),
  isAvailable: () => Boolean(dndCalendar()),
  capture: dndCapture,
  reportingCalendar,
});
