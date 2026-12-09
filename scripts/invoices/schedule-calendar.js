import { reportingProvider } from "./foundry-game-time.js";

export function scheduleCalendar() {
  const { id: providerId, calendar } = reportingProvider();
  if (!calendar?.clock || !calendar.identity || !calendar.clock.minute) return null;
  return { ...calendar, key: JSON.stringify([providerId, calendar.identity]) };
}
