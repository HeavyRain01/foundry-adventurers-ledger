/** Lowest tested releases for direct adapters. Fixture versions are selected separately. */
export const SYSTEM_MINIMUM = Object.freeze({
  dnd5e: "6.1.2",
  pf2e: "8.6.1",
  sf2e: "1.7.2",
  TheWitcherTRPG: "14.2.1",
});

export const CALENDARIA_MINIMUM = "1.4.11";

export const REBORN_MINIMUM = "2.6.1";

export const WORLD_CALENDAR_MODULE = Object.freeze({
  TIMEKEEPING: "simple-timekeeping",
  MINI: "wgtgm-mini-calendar",
});

export const WORLD_CALENDAR_MINIMUM = Object.freeze({
  [WORLD_CALENDAR_MODULE.TIMEKEEPING]: "3.1.0",
  [WORLD_CALENDAR_MODULE.MINI]: "11.0.2",
});

// Accept the v prefix used by The Witcher and compare numeric release components.
// A prerelease of the minimum itself precedes the tested release.
export function meetsMinimum(version, minimum) {
  if (typeof version !== "string" || !minimum) return false;

  const release = /^v?(\d+(?:\.\d+)*)(-[\w.-]+)?(?:\+[\w.-]+)?$/i.exec(version);

  if (!release) return false;

  const installed = release[1].split(".").map(Number);
  const required = minimum.split(".").map(Number);

  for (let index = 0; index < Math.max(installed.length, required.length); index++) {
    const difference = (installed[index] ?? 0) - (required[index] ?? 0);

    if (difference) return difference > 0;
  }

  return !release[2];
}

export function supportsSystem(systemId) {
  return (
    game.system.id === systemId &&
    Object.hasOwn(SYSTEM_MINIMUM, systemId) &&
    meetsMinimum(game.system.version, SYSTEM_MINIMUM[systemId])
  );
}
