import { calendariaProvider } from "../../foundry/calendar/calendaria-provider.js";
import { dnd5eProvider } from "./dnd5e.js";
import { pf2eProvider } from "./pf2e.js";

// Automatic capture tries these in order, then registered providers by ID.
export const CALENDAR_PROVIDERS = Object.freeze([calendariaProvider, dnd5eProvider, pf2eProvider]);
