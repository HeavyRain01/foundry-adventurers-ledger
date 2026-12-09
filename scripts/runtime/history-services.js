import { historyEntries } from "../invoices/history-entries-core.js";
import { historyRoster } from "../invoices/foundry-history-roster.js";

export function historyServices(issuance, list, sendReminder, catalog) {
  return {
    list,
    sendReminder,
    catalog,
    series: issuance.listSeries,
    historyRoster: () => historyRoster(issuance),
    async retryHistory(entryId) {
      if (!game.user.isGM) return { error: "Forbidden" };
      const [invoices, roster] = await Promise.all([list(), historyRoster(issuance)]);
      const entry = historyEntries(invoices, {}, roster, true).find((row) => row.id === entryId);
      return entry ? issuance.retryMissing(entry) : { error: "HistoryEntryUnavailable" };
    },
  };
}
