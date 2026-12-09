import { createdEvent } from "./history-entries-core.js";

function issueDates(entry) {
  if (!entry.invoices.length && entry.type === "scheduled")
    return { game: entry.record.dueSeconds, display: entry.record.next };
  const events = entry.invoices.map(createdEvent).filter(Boolean);
  events.sort((first, second) => first.timestamp - second.timestamp);
  const gameTime = events.find((event) => Number.isFinite(event.gameTime?.worldSeconds))?.gameTime;
  return { real: events[0]?.timestamp, game: gameTime?.worldSeconds, display: gameTime?.display };
}

export function orderHistory(entries, clock) {
  const dated = entries.map((entry) => ({ entry, dates: issueDates(entry) }));
  const shown = dated.filter(({ dates }) => clock === "real" || Number.isFinite(dates.game));
  const time = (row) => (Number.isFinite(row.dates[clock]) ? row.dates[clock] : -Infinity);
  shown.sort(
    (first, second) => time(second) - time(first) || first.entry.id.localeCompare(second.entry.id),
  );
  return { shown, excluded: dated.length - shown.length };
}
