import { createHistoryController } from "../controllers/history-controller.js";
import { createHistoryService } from "../domains/reporting/history/history-service.js";
import { historyRepository } from "../infrastructure/foundry/foundry-history-roster.js";
import { watchHistoryRecords } from "../infrastructure/foundry/history-hooks.js";
import { historyRetry } from "../domains/transactions/issuance/history-retry-service.js";
import { openHistory } from "../ui/history/history.js";

export function historyRuntime({ issuance, repository, reports }, list) {
  const service = createHistoryService(historyRepository(list, issuance), reports.history);
  const retry = historyRetry(repository, service.load, issuance.retryMissing);

  return {
    connect: (view, pending, initial) =>
      createHistoryController(service, view, pending, initial, retry),
    canOpen: service.canOpen,
    subscribe: watchHistoryRecords,
    open: async (canRespond, actions) => openHistory(await service.load(), canRespond, actions),
  };
}
