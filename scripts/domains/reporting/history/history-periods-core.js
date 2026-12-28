import { HISTORY_CLOCK, UNGROUPED } from "./history-options-core.js";
import { CALENDAR_UNIT, periodStart } from "../../calendar/periods-core.js";

function historyPeriod(dates, clock, unit, resolveCalendar) {
  const gameTime = clock === HISTORY_CLOCK.GAME ? dates.gameTime : undefined;

  if (!Number.isFinite(dates[clock])) return null;

  const seconds = clock === HISTORY_CLOCK.GAME ? dates.game : dates.real / 1000;

  if (clock === HISTORY_CLOCK.GAME && (!gameTime?.providerId || !gameTime.calendarId)) return null;
  try {
    const calendar = resolveCalendar(gameTime);

    if (!calendar) return null;

    const start = periodStart(calendar, seconds, unit);

    if (!Number.isFinite(start)) return null;

    return {
      calendar,
      period: { start, providerId: gameTime?.providerId, calendarId: gameTime?.calendarId },
    };
  } catch {
    // A provider may no longer support the calendar or the saved date.
    return null;
  }
}

function periodDates(calendar, start, unit) {
  const date = (time) => {
    const { year, month, day } = calendar.parts(time);
    const name = calendar.months(year)[month - 1];

    if (!name || ![year, month, day].every(Number.isFinite)) return null;

    const short = unit !== CALENDAR_UNIT.MONTH && calendar.shortMonth?.(month);

    return {
      year,
      month,
      day,
      name: unit === CALENDAR_UNIT.MONTH ? name : short || name.slice(0, 3),
    };
  };

  try {
    const first = date(start);
    const last =
      unit === CALENDAR_UNIT.WEEK ? date(calendar.addDays(start, calendar.weekLength - 1)) : first;

    return first && last ? { first, last } : null;
  } catch {
    // Older dates or the far end of a week may be outside the provider's range.
    return null;
  }
}

// Consume only the permission-filtered, ordered rows returned by orderHistory.
export function historyPeriods(shown, clock, unit, resolveCalendar, oldestFirst = false) {
  if (!shown.length) return [];
  if (unit === UNGROUPED) return [{ period: null, rows: shown }];

  const groups = new Map();
  const unresolved = [];

  for (const row of shown) {
    const resolved = historyPeriod(row.dates, clock, unit, resolveCalendar);

    if (!resolved) {
      unresolved.push(row);
      continue;
    }

    const { calendar, period } = resolved;
    const key = JSON.stringify(period);

    if (!groups.has(key)) {
      const dates = periodDates(calendar, period.start, unit);

      groups.set(key, dates && { period, ...dates, rows: [] });
    }

    const group = groups.get(key);

    if (group) group.rows.push(row);
    else unresolved.push(row);
  }

  const direction = oldestFirst ? 1 : -1;
  const periods = [...groups.values()]
    .filter(Boolean)
    .sort((first, second) => direction * (first.period.start - second.period.start));

  if (unresolved.length) periods.push({ period: null, rows: unresolved });

  return periods;
}
