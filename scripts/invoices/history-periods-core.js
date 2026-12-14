import { periodStart } from "./statistics-periods-core.js";

function historyPeriod(dates, clock, unit, resolveCalendar) {
  const gameTime = clock === "game" ? dates.gameTime : undefined;
  if (!Number.isFinite(dates[clock])) return null;
  const seconds = clock === "game" ? dates.game : dates.real / 1000;
  if (clock === "game" && (!gameTime?.providerId || !gameTime.calendarId)) return null;
  try {
    const calendar = resolveCalendar(gameTime);
    if (!calendar) return null;
    const start = periodStart(calendar, seconds, unit);
    if (!Number.isFinite(start)) return null;
    return { start, providerId: gameTime?.providerId, calendarId: gameTime?.calendarId };
  } catch {
    // A provider may no longer support the calendar or the saved date.
    return null;
  }
}

// Consume only the permission-filtered, ordered rows returned by orderHistory.
export function historyPeriods(shown, clock, unit, resolveCalendar) {
  if (!shown.length) return [];
  if (unit === "none") return [{ period: null, rows: shown }];
  const groups = new Map();
  const unresolved = [];
  for (const row of shown) {
    const period = historyPeriod(row.dates, clock, unit, resolveCalendar);
    if (!period) {
      unresolved.push(row);
      continue;
    }
    const key = JSON.stringify(period);
    if (!groups.has(key)) groups.set(key, { period, rows: [] });
    groups.get(key).rows.push(row);
  }
  const periods = [...groups.values()].sort(
    (first, second) => second.period.start - first.period.start,
  );
  if (unresolved.length) periods.push({ period: null, rows: unresolved });
  return periods;
}
