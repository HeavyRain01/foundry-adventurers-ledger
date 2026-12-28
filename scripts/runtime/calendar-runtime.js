import { editCalendarRange } from "../controllers/calendar-controller.js";
import { createGameTimeService } from "../domains/calendar/game-time-service.js";
import { customRange } from "../domains/reporting/report-ranges-core.js";
import { CALENDAR_PROVIDERS } from "../infrastructure/systems/calendar/providers.js";
import {
  registerCalendarSetting,
  selection,
  worldTime,
} from "../infrastructure/foundry/calendar/calendar-settings.js";
import { realCalendar } from "../infrastructure/foundry/calendar/real-calendar.js";
import { bindScheduleCalendar } from "../infrastructure/foundry/calendar/schedule-calendar.js";
import { rangeEditor } from "../ui/calendar/range-editor.js";

function editRange(body, report, state, render) {
  const view = rangeEditor(body, report, state, render);

  return editCalendarRange(view, (from, through) => customRange(report, from, through));
}

export function registerGameTime() {
  const time = createGameTimeService(CALENDAR_PROVIDERS, { selection, worldTime, realCalendar });

  registerCalendarSetting(time);
  bindScheduleCalendar(time.scheduleCalendar);

  return {
    register: time.register,
    list: time.list,
    capture: time.capture,
    scheduleCalendar: time.scheduleCalendar,
    reports: {
      clock: time.reportClock,
      hasGameTime: () => time.reportingCalendar().active,
      history: (saved) => (saved?.providerId ? time.historyCalendar(saved) : realCalendar()),
      editRange,
    },
  };
}
