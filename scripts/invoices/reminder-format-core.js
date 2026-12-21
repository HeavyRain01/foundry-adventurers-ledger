import { interpolateDescription } from "../core/description.js";

export function elapsedText(milliseconds, locale) {
  const units = [
    [86400, "day"],
    [3600, "hour"],
    [60, "minute"],
    [1, "second"],
  ];
  const seconds = Math.floor(milliseconds / 1000);
  const [size, unit] = units.find(([size]) => seconds >= size) ?? units.at(-1);
  return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" }).format(
    Math.floor(seconds / size),
  );
}

export function reminderValue(key, recorded, locale) {
  if (key.includes("Elapsed")) return elapsedText(recorded, locale);
  if (key.endsWith("Game")) return recorded;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "medium" }).format(
    recorded,
  );
}

export function reminderMessage(text, format, times, locale) {
  const inputs = Object.fromEntries(
    Object.entries(times).map(([key, recorded]) => [key, reminderValue(key, recorded, locale)]),
  );
  return interpolateDescription(text, inputs, format);
}

const phrases = [
  ["issue", "ReminderIssuedOn"],
  ["latest", "ReminderChangedOn"],
  ["issueElapsed", "ReminderSinceIssue"],
  ["latestElapsed", "ReminderSinceChange"],
];

export function suggestedReminder(status, keys, translate, requiresPayment, introduction) {
  const opening = { partial: "ReminderPartial", denied: "ReminderDeclined" };
  const defaultOpening = requiresPayment ? "ReminderPayment" : "ReminderDefault";
  const sentences = [introduction || translate(opening[status] ?? defaultOpening)];
  for (const [prefix, phrase] of phrases) {
    const clock = (suffix) => {
      const key = prefix + suffix;
      return (
        keys.has(key) && translate("Reminder" + suffix + "Value", { value: "{{" + key + "}}" })
      );
    };
    const real = clock("Real");
    const game = clock("Game");
    const clocks = real && game ? translate("ReminderPair", { real, game }) : real || game;
    if (clocks) sentences.push(translate(phrase, { value: clocks }));
  }
  return sentences.join(" ");
}
