import { intervalSignature } from "../../invoices/statistics-periods-core.js";
import { fullDate } from "../../invoices/statistics-dates-core.js";
import { translate } from "../dialogs.js";

const units = { day: "StatsDay", week: "StatsWeek", month: "StatsMonth", year: "StatsYear" };
function unitLabel(choice) {
  return choice.span
    ? translate("StatsYears", { count: choice.span })
    : translate(units[choice.unit]);
}

function periodOptions(intervals) {
  return [
    {
      key: "auto",
      label: translate("StatsAuto", { unit: unitLabel(intervals.auto) }),
      selected: intervals.period === "auto",
    },
    ...intervals.choices.map((choice) => ({
      key: choice.unit,
      selected: intervals.period === choice.unit,
      disabled: choice.reason === "limit",
      label:
        choice.reason === "limit"
          ? translate("StatsLimit" + choice.unit, { unit: unitLabel(choice) })
          : unitLabel(choice),
    })),
  ];
}

function reportDateFormatter(calendar) {
  const { lang } = game.i18n;
  if (!calendar.native || !["ru", "uk"].includes(lang)) return null;
  return new Intl.DateTimeFormat(lang, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function ticks(calendar, choice) {
  const dateFormatter = reportDateFormatter(calendar);
  return new Map(
    choice.starts.map((start) => {
      const { year, month, day } = calendar.parts(start);
      const name = calendar.shortMonth?.(month) ?? calendar.months(year)[month - 1].slice(0, 3);
      const tick = {
        day,
        week: day + " " + name,
        month: name,
        year,
        years: year + "–" + Math.min(choice.last, year + choice.span - 1),
      }[choice.unit];
      const dateLabel = dateFormatter?.format(start * 1000) ?? fullDate(calendar, start);
      return [start, { label: choice.unit === "years" ? tick : dateLabel, tick }];
    }),
  );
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

export function statisticsCalendar(period) {
  const { calendar, bounds, intervals } = period;
  return {
    ...period,
    buckets: ticks(calendar, intervals.selected),
    signature: intervalSignature(intervals),
    periods: periodOptions(intervals),
    unit: intervals.selected.unit,
    caption: caption(calendar, bounds.start, bounds.through),
  };
}
