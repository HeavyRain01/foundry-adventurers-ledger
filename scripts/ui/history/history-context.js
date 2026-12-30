import { HISTORY_OUTCOME } from "../../domains/reporting/history/history-options-core.js";
import { REPORT_RANGE } from "../../domains/reporting/report-options-core.js";
import { documentFilterOptions } from "../blocks/document-filter-options/document-filter-options.js";
import { historyStatus } from "../../domains/reporting/history/history-core.js";
import { historyOutcomeLabel } from "./history-record.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { STATUS_KEYS } from "../individual/invoice-windows.js";

function historyOutcomes(pending) {
  return pending
    ? ["pending", "partial"]
    : Object.keys(STATUS_KEYS).flatMap((status) =>
        status === "paid"
          ? [HISTORY_OUTCOME.PAID, HISTORY_OUTCOME.ACCEPTED]
          : historyStatus(status),
      );
}

const HISTORY_RANGES = Object.freeze([
  REPORT_RANGE.LIFETIME,
  REPORT_RANGE.LAST_7_DAYS,
  REPORT_RANGE.LAST_4_WEEKS,
  REPORT_RANGE.LAST_3_MONTHS,
  REPORT_RANGE.PAST_YEAR,
  REPORT_RANGE.CUSTOM,
]);

export function historyContext({ subjects, isGM, pending, types, gameDates }, calendar) {
  return {
    isGM,
    pending,
    showStatus: isGM || !pending,
    recovery: isGM && !pending,
    pendingTitle: translate(isGM ? "PendingInvoices" : "MyPendingInvoices"),
    gameClock: calendar.hasGameTime() && gameDates,
    types: types.map((key) => ({ id: key, label: translate("HistoryType" + key) })),
    ranges: HISTORY_RANGES.map((key) => ({
      id: key,
      label: translate("StatsRange" + key),
    })),
    actors: documentFilterOptions(subjects, "actorId", "actorName", game.actors),
    recipients: isGM
      ? documentFilterOptions(subjects, "recipientId", "recipientName", game.users)
      : [],
    statuses: Array.from(new Set(historyOutcomes(pending)), (outcome) => ({
      id: outcome,
      name: historyOutcomeLabel(outcome),
    })),
  };
}
