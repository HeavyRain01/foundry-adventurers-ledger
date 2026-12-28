import { CALENDAR_UNIT } from "../../domains/calendar/periods-core.js";
import {
  HISTORY_CLOCK,
  HISTORY_ORDER,
  UNGROUPED,
} from "../../domains/reporting/history/history-options-core.js";
import { historyCount } from "./history-dates.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

function periodLabel({ first, last }, unit, showYear) {
  const sameYear = first.year === last.year;
  const suffix = showYear || !sameYear ? " " + last.year : "";

  if (unit === CALENDAR_UNIT.MONTH) return first.name + suffix;

  const through = last.day + " " + last.name + suffix;

  if (unit === CALENDAR_UNIT.DAY) return through;
  if (sameYear && first.month === last.month) return first.day + "–" + through;

  const from = first.day + " " + first.name + (sameYear ? "" : " " + first.year);

  return from + " – " + through;
}

function headingFor(group, unit, labels, showYear) {
  if (!group.period) return translate("HistoryCalendarUnavailable");

  const saved = group.rows[0].dates.gameTime;
  const label = periodLabel(group, unit, showYear);

  if (!labels) return label;

  const calendar =
    labels.get(saved.calendarLabel).size > 1
      ? saved.providerLabel + " · " + saved.calendarLabel
      : saved.calendarLabel;

  return label + " · " + calendar;
}

function mixedCalendars(shown) {
  const labels = new Map();
  const identities = new Set();

  for (const { dates } of shown) {
    const saved = dates.gameTime;
    const identity = JSON.stringify([saved?.providerId, saved?.calendarId]);

    identities.add(identity);
    if (!labels.has(saved?.calendarLabel)) labels.set(saved?.calendarLabel, new Set());
    labels.get(saved?.calendarLabel).add(identity);
  }

  return identities.size > 1 ? labels : null;
}

export function groupedHistory({ shown, clock, unit, groups }, display) {
  if (!shown.length) return [];
  if (unit === UNGROUPED) return [{ rows: shown.map(display) }];

  const labels = clock === HISTORY_CLOCK.GAME && mixedCalendars(shown);
  const years = new Set(groups.flatMap(({ first }) => (first ? [first.year] : [])));

  return groups.map((group) => ({
    heading: headingFor(group, unit, labels, clock === HISTORY_CLOCK.REAL || years.size > 1),
    count: historyCount(group.rows.length),
    rows: group.rows.map(display),
  }));
}

export function bindHistoryOrder(filters, refresh) {
  const button = filters.querySelector("[data-history-order]");

  button?.addEventListener("click", () => {
    const oldest = button.value !== HISTORY_ORDER.OLDEST;

    button.value = oldest ? HISTORY_ORDER.OLDEST : HISTORY_ORDER.NEWEST;

    const label = translate(oldest ? "HistoryOldestFirst" : "HistoryNewestFirst");

    button.title = label;
    button.setAttribute("aria-label", label);
    refresh();
  });
}
