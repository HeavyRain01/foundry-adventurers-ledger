import { MODULE_ID } from "../../core/identity.js";
import { reportingProvider } from "../../invoices/foundry-game-time.js";
import { realCalendar } from "../../invoices/reporting-calendars.js";
import { reportingSettings, displayFlag } from "../../invoices/reporting-currencies.js";

export function calendarProvider() {
  const provider = reportingProvider();
  const builtin = ["automatic", "disabled"].includes(provider.id);
  const calendar = provider.calendar ?? realCalendar(game.i18n.lang);
  const available = Boolean(provider.calendar || builtin);
  const identity = [provider.id, calendar.identity ?? "", calendar.label ?? ""].join(":");

  return { calendar, available, identity };
}

export function statisticsRepository(list, catalog) {
  return {
    list,
    catalog: () => catalog.historyEntries(),
    viewer: () => ({ id: game.user.id, isGM: game.user.isGM }),
    settings: () => ({
      clock: calendarProvider(),
      currency: reportingSettings(),
      preference: game.user.getFlag(MODULE_ID, displayFlag),
      locale: game.i18n.lang,
    }),
  };
}

const LAYOUT_FLAG = "statisticsPanelLayout";

export const statisticsPreferences = {
  layout: () => game.user.getFlag(MODULE_ID, LAYOUT_FLAG),
  saveLayout: (layout) => game.user.setFlag(MODULE_ID, LAYOUT_FLAG, structuredClone(layout)),
  saveDisplay: (preference) => game.user.setFlag(MODULE_ID, displayFlag, preference),
};
