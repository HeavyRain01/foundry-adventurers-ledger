import { interpolateDescription } from "../../core/description.js";

export const REMINDER_CLOCK = Object.freeze({ REAL: "Real", GAME: "Game" });

export const REMINDER_TIME = Object.freeze({
  ISSUE: "issue",
  LATEST: "latest",
  SINCE_ISSUE: "issueElapsed",
  SINCE_LATEST: "latestElapsed",
});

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
  if (key.endsWith(REMINDER_CLOCK.GAME)) return recorded;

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

const PHRASES = [
  [REMINDER_TIME.ISSUE, "ReminderIssuedOn"],
  [REMINDER_TIME.LATEST, "ReminderChangedOn"],
  [REMINDER_TIME.SINCE_ISSUE, "ReminderSinceIssue"],
  [REMINDER_TIME.SINCE_LATEST, "ReminderSinceChange"],
];

export function suggestedReminder(status, keys, translate, requiresPayment, introduction) {
  const opening = { partial: "ReminderPartial", denied: "ReminderDeclined" };
  const defaultOpening = requiresPayment ? "ReminderPayment" : "ReminderDefault";
  const sentences = [introduction || translate(opening[status] ?? defaultOpening)];

  for (const [prefix, phrase] of PHRASES) {
    const clock = (suffix) => {
      const key = prefix + suffix;

      return (
        keys.has(key) && translate("Reminder" + suffix + "Value", { value: "{{" + key + "}}" })
      );
    };
    const real = clock(REMINDER_CLOCK.REAL);
    const game = clock(REMINDER_CLOCK.GAME);
    const clocks = real && game ? translate("ReminderPair", { real, game }) : real || game;

    if (clocks) sentences.push(translate(phrase, { value: clocks }));
  }

  return sentences.join(" ");
}
