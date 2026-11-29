export const AUTOMATIC_GAME_TIME = "automatic";
export const DISABLED_GAME_TIME = "disabled";

function cleanText(text, maxLength = 200) {
  return typeof text === "string" && text.trim().length <= maxLength ? text.trim() : "";
}

function synchronousResult(providerOutput) {
  if (typeof providerOutput?.then !== "function") return providerOutput;
  Promise.resolve(providerOutput).catch(() => {});
}

function available(provider) {
  try {
    return !provider.isAvailable || synchronousResult(provider.isAvailable()) === true;
  } catch {
    return false;
  }
}

function snapshot(provider, worldSeconds) {
  try {
    const captured = synchronousResult(provider.capture(worldSeconds));
    const display = cleanText(captured?.display, 500);
    const calendarId = cleanText(captured?.calendarId);
    const calendarLabel = cleanText(captured?.calendarLabel);
    if (!display || !calendarId || !calendarLabel) return null;
    return {
      version: 1,
      providerId: provider.id,
      providerLabel: provider.label,
      worldSeconds,
      calendarId,
      calendarLabel,
      display,
    };
  } catch {
    return null;
  }
}

function registerProvider(external, builtIns, definition) {
  const { id: providerId, label, capture, isAvailable } = definition ?? {};
  if (
    typeof providerId !== "string" ||
    !/^[a-z0-9][a-z0-9-]*:[a-z0-9][a-z0-9-]*$/.test(providerId) ||
    providerId.length > 100 ||
    builtIns.some((provider) => provider.id === providerId) ||
    external.has(providerId) ||
    !cleanText(label) ||
    typeof capture !== "function" ||
    (isAvailable !== undefined && typeof isAvailable !== "function")
  )
    throw new TypeError("Invalid or duplicate game-time provider.");
  const provider = { id: providerId, label: cleanText(label), capture, isAvailable };
  external.set(providerId, provider);
  return () => external.get(providerId) === provider && external.delete(providerId);
}

function captureGameTime(candidates, choice, worldSeconds) {
  if (choice === DISABLED_GAME_TIME || !Number.isFinite(worldSeconds)) return null;
  for (const provider of candidates()) {
    if (choice !== AUTOMATIC_GAME_TIME && provider.id !== choice) continue;
    if (!available(provider)) continue;
    const captured = snapshot(provider, worldSeconds);
    if (captured || choice !== AUTOMATIC_GAME_TIME) return captured;
  }
  return null;
}

export function createGameTimeService(builtIns, { selection, worldTime }) {
  const external = new Map();
  const candidates = () => [
    ...builtIns.map((definition) => ({ ...definition, label: definition.label() })),
    ...Array.from(external.keys())
      .sort()
      .map((providerId) => external.get(providerId)),
  ];
  return {
    register: (definition) => registerProvider(external, builtIns, definition),
    list: () =>
      candidates().map((provider) => ({
        id: provider.id,
        label: provider.label,
        available: available(provider),
      })),
    capture: () => captureGameTime(candidates, selection(), worldTime()),
  };
}
