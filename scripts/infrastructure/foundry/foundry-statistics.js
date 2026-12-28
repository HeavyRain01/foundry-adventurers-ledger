import { MODULE_ID } from "../../core/identity.js";
import { reportingSettings, displayFlag } from "../../invoices/reporting-currencies.js";

export function statisticsRepository(list, catalog, reportClock) {
  return {
    list,
    catalog: () => catalog.historyEntries(),
    viewer: () => ({ id: game.user.id, isGM: game.user.isGM }),
    settings: () => ({
      clock: reportClock(),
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
