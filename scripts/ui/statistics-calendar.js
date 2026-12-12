import { reportingProvider } from "../invoices/foundry-game-time.js";
import { realCalendar } from "../invoices/reporting-calendars.js";
import {
  reportBounds,
  timelineIntervals,
  intervalSignature,
} from "../invoices/statistics-periods-core.js";
import { fullDate } from "../invoices/statistics-dates-core.js";
import { confirmedPayments, confirmedRewards } from "../invoices/statistics-core.js";
import { translate } from "./dialogs.js";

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

export function statisticsCalendar(invoices, state) {
  const { calendar, available, identity } = calendarProvider();
  if (state.custom?.identity !== identity && state.range === "custom") state.range = "day";
  const payments = available ? confirmedPayments(invoices, calendar.eventTime) : [];
  const rewards = available ? confirmedRewards(invoices, calendar.eventTime) : [];
  const earliest = [...payments, ...rewards].reduce(
    (min, row) => Math.min(min, row.time),
    Infinity,
  );
  const bounds = reportBounds(calendar, state.range, state.custom, earliest);
  const intervals = timelineIntervals(calendar, bounds, state.period, state.plotWidth);
  state.period = intervals.period;
  const rows = (state.mode === "rewards" ? rewards : payments).filter(
    (row) =>
      row.time >= bounds.start && row.time < bounds.end && row.time <= (bounds.now ?? Infinity),
  );
  return {
    calendar,
    bounds,
    identity,
    available,
    rows,
    buckets: ticks(calendar, intervals.selected),
    signature: intervalSignature(intervals),
    unit: intervals.selected.unit,
    periods: periodOptions(intervals),
    key: (time) => intervals.selected.starts.findLast((start) => start <= time),
    caption: caption(calendar, bounds.start, bounds.through),
  };
}

export function calendarProvider() {
  const provider = reportingProvider();
  const builtin = ["automatic", "disabled"].includes(provider.id);
  const calendar = provider.calendar ?? realCalendar(game.i18n.lang);
  const available = Boolean(provider.calendar || builtin);
  const identity = [provider.id, calendar.identity ?? "", calendar.label ?? ""].join(":");
  return { calendar, available, identity };
}
