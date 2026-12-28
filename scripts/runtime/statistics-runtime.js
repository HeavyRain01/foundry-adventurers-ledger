import { createStatisticsController } from "../controllers/statistics-controller.js";
import {
  statisticsPreferences,
  statisticsRepository,
} from "../infrastructure/foundry/foundry-statistics.js";
import { createStatisticsService } from "../domains/reporting/statistics/statistics-service.js";
import { openStatistics } from "../ui/statistics/statistics-dialog.js";

export function statisticsRuntime(list, catalog, reportClock) {
  const service = createStatisticsService(statisticsRepository(list, catalog, reportClock));
  const host = (initial) => ({
    connect: (view) => createStatisticsController(service, view, initial),
    preferences: statisticsPreferences,
  });

  return {
    pane: host(),
    open: async (actions) => openStatistics(host(await service.load()), actions),
  };
}
