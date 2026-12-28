import { HISTORY_CLOCK } from "./history-options-core.js";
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

export function orderHistory(entries, clock, oldestFirst = false) {
  const dated = entries.map((entry) => ({ entry, dates: issueDates(entry) }));
  const shown = dated.filter(
    ({ dates }) => clock === HISTORY_CLOCK.REAL || Number.isFinite(dates.game),
  );
  const direction = oldestFirst ? 1 : -1;
  const realTime = ({ dates }) => (Number.isFinite(dates.real) ? dates.real * direction : Infinity);

  shown.sort((first, second) => {
    const gameOrder =
      clock === HISTORY_CLOCK.GAME ? direction * (first.dates.game - second.dates.game) : 0;

    return (
      gameOrder ||
      realTime(first) - realTime(second) ||
      first.entry.id.localeCompare(second.entry.id)
    );
  });

  return { shown, excluded: dated.length - shown.length };
}
