import { watchHistoryRecords } from "../infrastructure/foundry/history-hooks.js";
import { createSchedulingController } from "../controllers/scheduling-controller.js";
import { createOccurrenceService } from "../domains/scheduling/occurrence-service.js";
import { createScheduleService } from "../domains/scheduling/schedule-service.js";
import { createScheduleQuery } from "../domains/scheduling/schedule-query-service.js";
import { scheduleRepository } from "../infrastructure/persistence/schedule-repository.js";
import { foundryNotices } from "../infrastructure/foundry/schedule-notices.js";
import { scheduleSource } from "../infrastructure/systems/calendar/providers.js";
import { dueDate } from "../infrastructure/foundry/foundry-history-roster.js";
import { prepareGroup } from "../domains/transactions/issuance/issuance-service.js";
import { observe, reportError, translate } from "../infrastructure/foundry/client-messages.js";
import { noticeContent, changedFields } from "../ui/scheduling/schedule-notices.js";
import { scheduleWorkspace } from "../ui/scheduling/schedules.js";

function workspace(repository, commands, scheduleCalendar) {
  return (shared, catalog, list, openHistory) => {
    const query = createScheduleQuery(repository, shared.list, list);
    const host = {
      scheduleCalendar,
      dueDate,
      watchHistoryRecords,
      source: scheduleSource,
      openShared: shared.open,
      connect: (view) => createSchedulingController(query, commands, view),
    };

    return scheduleWorkspace(host, catalog, openHistory);
  };
}

export function schedulingRuntime(records, client, invoices, issuance, notes) {
  const repository = scheduleRepository(records, client);
  const { scheduleCalendar } = client;
  const dependencies = { repository, scheduleCalendar, issuance, notes };
  const { scan, issueNow } = createOccurrenceService({
    ...dependencies,
    capture: client.captureGameTime,
    reportError,
    warn: (key) => ui.notifications.warn(translate(key)),
  });
  const requestScan = () => observe(scan());
  const commands = createScheduleService({
    ...dependencies,
    issueNow,
    requestScan,
    prepare: (details, pairs, snapshot) => prepareGroup(invoices, details, pairs, snapshot),
    notices: foundryNotices(noticeContent, changedFields),
    now: () => Date.now(),
    logError: console.error,
  });

  return {
    scan,
    requestScan,
    queue: commands.queue,
    save: commands.save,
    workspace: workspace(repository, commands, scheduleCalendar),
  };
}
