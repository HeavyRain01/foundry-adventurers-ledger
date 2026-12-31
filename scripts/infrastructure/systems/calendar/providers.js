import { calendariaProvider } from "../../foundry/calendar/calendaria-provider.js";
import { rebornProvider } from "../../foundry/calendar/reborn-provider.js";
import { foundryWorldProvider } from "../../foundry/calendar/foundry-world-provider.js";
import { dnd5eProvider } from "./dnd5e.js";
import { pf2eProvider, sf2eProvider } from "./pf2e.js";

// Automatic capture tries these in order, then registered providers by ID.
export const CALENDAR_PROVIDERS = Object.freeze([
  calendariaProvider,
  rebornProvider,
  dnd5eProvider,
  pf2eProvider,
  sf2eProvider,
  foundryWorldProvider,
]);

/** Resolve saved provider labels even if the original clock is currently unavailable. */
export function scheduleSource(record) {
  const [providerId, calendarId] = record.timer ? JSON.parse(record.timer.key) : [];
  const suffix = providerId?.split(":").at(-1);
  const provider = record.trigger
    ? calendariaProvider
    : CALENDAR_PROVIDERS.find((item) => item.id.split(":").at(-1) === suffix);

  return {
    label: provider?.label() ?? suffix,
    calendarId: record.trigger?.calendarId || provider?.calendarId?.(calendarId) || calendarId,
    tracked: provider === calendariaProvider,
  };
}
