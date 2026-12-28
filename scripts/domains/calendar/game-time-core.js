export const AUTOMATIC_GAME_TIME = "automatic";

export const DISABLED_GAME_TIME = "disabled";

export function worldEventSeconds(event) {
  return event.worldSeconds ?? event.gameTime?.worldSeconds;
}

/** Missing explicit providers and capture-only clocks must not expose real events as game dates. */
export function reportClock(provider, realCalendar) {
  const fallback = [AUTOMATIC_GAME_TIME, DISABLED_GAME_TIME].includes(provider.id);
  const calendar = provider.calendar ?? realCalendar();
  const available = Boolean(provider.calendar || fallback);
  const identity = [provider.id, calendar.identity ?? "", calendar.label ?? ""].join(":");

  return { calendar, available, identity };
}

/** A reporting calendar may lack a stable identity or scheduling units. */
export function scheduleClock({ id: providerId, calendar }) {
  if (!calendar?.clock || !calendar.identity || !calendar.clock.minute) return null;

  return { ...calendar, key: JSON.stringify([providerId, calendar.identity]) };
}
