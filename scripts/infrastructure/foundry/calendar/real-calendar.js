import { gregorianCalendar } from "../../../domains/calendar/gregorian-core.js";

export function realCalendar(locale = game.i18n.lang) {
  return {
    ...gregorianCalendar(locale),
    identity: Intl.DateTimeFormat().resolvedOptions().timeZone,
    label: undefined,
    now: () => Date.now() / 1000,
    eventTime: (event) => (Number.isFinite(event.timestamp) ? event.timestamp / 1000 : undefined),
  };
}
