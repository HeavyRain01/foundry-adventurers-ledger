import { fullDate } from "../../domains/calendar/dates-core.js";

export function reportDateFormatter(calendar) {
  const { lang } = game.i18n;

  if (!calendar.native || !["ru", "uk"].includes(lang)) return null;

  return new Intl.DateTimeFormat(lang, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function caption(calendar, start, through) {
  const dateFormatter = reportDateFormatter(calendar);

  if (dateFormatter) return dateFormatter.formatRange(start * 1000, through * 1000);

  const first = calendar.parts(start),
    last = calendar.parts(through);

  if (first.year === last.year && first.month === last.month && first.day === last.day)
    return fullDate(calendar, through);

  const from =
    first.year !== last.year
      ? fullDate(calendar, start)
      : first.month === last.month
        ? first.day
        : first.day + " " + calendar.months(first.year)[first.month - 1];

  return from + " – " + fullDate(calendar, through);
}
