import { createdEvent } from "./history-entries-core.js";

function issueDates(entry) {
  const events = entry.invoices.map(createdEvent).filter(Boolean);
  events.sort((first, second) => first.timestamp - second.timestamp);
  const gameTime = events.find((event) => Number.isFinite(event.gameTime?.worldSeconds))?.gameTime;
  return {
    real: events[0]?.timestamp,
    game: gameTime?.worldSeconds,
    display: gameTime?.display,
    gameTime,
  };
}

export function orderHistory(entries, clock) {
  const dated = entries.map((entry) => ({ entry, dates: issueDates(entry) }));
  const shown = dated.filter(({ dates }) => clock === "real" || Number.isFinite(dates.game));
  const realTime = ({ dates }) => (Number.isFinite(dates.real) ? dates.real : -Infinity);
  shown.sort((first, second) => {
    const gameOrder = clock === "game" ? second.dates.game - first.dates.game : 0;
    return (
      gameOrder ||
      realTime(second) - realTime(first) ||
      first.entry.id.localeCompare(second.entry.id)
    );
  });
  return { shown, excluded: dated.length - shown.length };
}
