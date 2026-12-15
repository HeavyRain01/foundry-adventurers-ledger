import { historyCalendar } from "../invoices/foundry-game-time.js";
import { historyPeriods } from "../invoices/history-periods-core.js";
import { realCalendar } from "../invoices/reporting-calendars.js";
import { historyCount } from "./history-dates.js";
import { translate } from "./dialogs.js";

function calendarLookup() {
  const calendars = new Map();
  return (saved) => {
    const key = JSON.stringify([saved?.providerId, saved?.calendarId]);
    if (!calendars.has(key))
      calendars.set(key, saved?.providerId ? historyCalendar(saved) : realCalendar(game.i18n.lang));
    return calendars.get(key);
  };
}

function periodLabel({ first, last }, unit, showYear) {
  const sameYear = first.year === last.year;
  const suffix = showYear || !sameYear ? " " + last.year : "";
  if (unit === "month") return first.name + suffix;
  const through = last.day + " " + last.name + suffix;
  if (unit === "day") return through;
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

export function groupedHistory(shown, clock, unit, display, oldestFirst) {
  if (!shown.length) return [];
  if (unit === "none") return [{ rows: shown.map(display) }];
  const resolve = calendarLookup();
  const groups = historyPeriods(shown, clock, unit, resolve, oldestFirst);
  const labels = clock === "game" && mixedCalendars(shown);
  const years = new Set(groups.flatMap(({ first }) => (first ? [first.year] : [])));
  return groups.map((group) => ({
    heading: headingFor(group, unit, labels, clock === "real" || years.size > 1),
    count: historyCount(group.rows.length),
    rows: group.rows.map(display),
  }));
}

export function bindHistoryOrder(filters, refresh) {
  const button = filters.querySelector("[data-history-order]");
  button?.addEventListener("click", () => {
    const oldest = button.value !== "oldest";
    button.value = oldest ? "oldest" : "newest";
    const label = translate(oldest ? "HistoryOldestFirst" : "HistoryNewestFirst");
    button.title = label;
    button.setAttribute("aria-label", label);
    refresh();
  });
}
