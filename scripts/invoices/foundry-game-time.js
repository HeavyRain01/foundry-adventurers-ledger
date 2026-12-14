import { LOCALE_PREFIX, MODULE_ID } from "../core/identity.js";
import {
  AUTOMATIC_GAME_TIME,
  createGameTimeService,
  DISABLED_GAME_TIME,
} from "./game-time-service.js";

import { worldCalendar, pf2eCalendar } from "./reporting-calendars.js";
let reporting;
export let historyCalendar;
export function reportingProvider() {
  return reporting();
}

const SETTING = "gameTimeProvider";
const MIN_CALENDARIA_VERSION = "1.4.11";
const localize = (key) => game.i18n.localize(`${LOCALE_PREFIX}.${key}`);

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

function dndCalendar() {
  if (game.system.id !== "dnd5e" || game.system.version !== "6.1.2") return null;
  const calendar = game.time.calendar;
  if (typeof calendar?.constructor.formatMonthDayYear === "function") return calendar;
  return null;
}

function dndCapture(worldSeconds) {
  const calendar = dndCalendar();
  if (!calendar) return null;
  const date = calendar.format(worldSeconds, "formatMonthDayYear");
  const time = calendar.format(worldSeconds, "formatHoursMinutesSeconds");
  const configuredId = game.settings.get("dnd5e", "calendar");
  const configured = CONFIG.DND5E.calendar.calendars.find(({ value: key }) => key === configuredId);
  if (!date || !time) return null;
  return {
    calendarId: configured?.config.name === calendar.name ? configuredId : calendar.name,
    calendarLabel: game.i18n.localize(calendar.name),
    display: `${date} ${time}`,
  };
}

function pf2eClock() {
  if (game.system.id === "pf2e" && game.system.version === "8.6.1") return game.pf2e?.worldClock;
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

const builtIns = [
  {
    id: `${MODULE_ID}:calendaria`,
    label: () => localize("CalendariaProvider"),
    isAvailable: () => Boolean(calendariaAPI()?.getActiveCalendar()),
    capture: calendariaCapture,
    reportingCalendar: () => worldCalendar(calendariaAPI().getActiveCalendar(), calendariaAPI()),
  },
  {
    id: `${MODULE_ID}:dnd5e`,
    label: () => localize("DnDCalendarProvider"),
    isAvailable: () => Boolean(dndCalendar()),
    capture: dndCapture,
    reportingCalendar: () => worldCalendar(dndCalendar()),
  },
  {
    id: `${MODULE_ID}:pf2e`,
    label: () => localize("PF2eClockProvider"),
    isAvailable: () => Boolean(pf2eClock()?.worldTime?.isValid),
    capture: pf2eCapture,
    reportingCalendar: pf2eCalendar,
  },
];

export function registerGameTime() {
  const selection = () => game.settings.get(MODULE_ID, SETTING);
  const time = createGameTimeService(builtIns, { selection, worldTime: () => game.time.worldTime });
  game.settings.register(MODULE_ID, SETTING, {
    name: `${LOCALE_PREFIX}.GameTimeProvider`,
    hint: `${LOCALE_PREFIX}.GameTimeProviderHint`,
    scope: "world",
    config: true,
    type: String,
    default: AUTOMATIC_GAME_TIME,
    choices: () => providerChoices(time, selection()),
  });
  reporting = time.reportingCalendar;
  historyCalendar = time.historyCalendar;
  return time;
}

function providerChoices(time, selected) {
  const choices = {
    [AUTOMATIC_GAME_TIME]: localize("GameTimeAutomatic"),
    [DISABLED_GAME_TIME]: localize("GameTimeDisabled"),
  };
  for (const provider of time.list()) {
    if (provider.available) choices[provider.id] = provider.label;
  }
  if (!Object.hasOwn(choices, selected))
    choices[selected] = game.i18n.format(`${LOCALE_PREFIX}.GameTimeUnavailable`, { id: selected });
  return choices;
}
