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
    (definition.reportingCalendar !== undefined &&
      typeof definition.reportingCalendar !== "function") ||
    (isAvailable !== undefined && typeof isAvailable !== "function")
  )
    throw new TypeError("Invalid or duplicate game-time provider.");
  const provider = {
    id: providerId,
    label: cleanText(label),
    capture,
    isAvailable,
    reportingCalendar: definition.reportingCalendar,
  };
  external.set(providerId, provider);
  return () => external.get(providerId) === provider && external.delete(providerId);
}

function resolveGameTime(candidates, choice, worldSeconds) {
  if (choice === DISABLED_GAME_TIME || !Number.isFinite(worldSeconds)) return null;
  for (const provider of candidates()) {
    if (choice !== AUTOMATIC_GAME_TIME && provider.id !== choice) continue;
    if (!available(provider)) continue;
    const captured = snapshot(provider, worldSeconds);
    if (captured) return { provider, captured };
    if (choice !== AUTOMATIC_GAME_TIME) return null;
  }
  return null;
}

function resolveReportCalendar(provider) {
  try {
    const calendar = synchronousResult(provider.reportingCalendar?.());
    const required = ["now", "eventTime", "months", "parts", "at", "addDays"];
    if (
      required.every((method) => typeof calendar?.[method] === "function") &&
      Number.isInteger(calendar.weekLength) &&
      calendar.weekLength > 0
    )
      return calendar;
  } catch {
    return undefined;
  }
}

function savedCalendar(providers, seconds, { providerId, calendarId }) {
  const provider = providers.find((candidate) => candidate.id === providerId);
  if (!provider || !available(provider) || !calendarId) return;
  if (snapshot(provider, seconds)?.calendarId === calendarId)
    return resolveReportCalendar(provider);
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
    historyCalendar: (saved) => savedCalendar(candidates(), worldTime(), saved),
    reportingCalendar() {
      const choice = selection();
      const provider = resolveGameTime(candidates, choice, worldTime())?.provider;
      if (provider)
        return { id: provider.id, active: true, calendar: resolveReportCalendar(provider) };
      return { id: choice };
    },
    register: (definition) => registerProvider(external, builtIns, definition),
    list: () =>
      candidates().map((provider) => ({
        id: provider.id,
        label: provider.label,
        available: available(provider),
      })),
    capture: () => resolveGameTime(candidates, selection(), worldTime())?.captured ?? null,
  };
}
