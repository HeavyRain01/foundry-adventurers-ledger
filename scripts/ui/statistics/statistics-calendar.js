import { caption, reportDateFormatter } from "../calendar/date-caption.js";
import {
  TIMELINE_PERIOD,
  INTERVAL_REASON,
} from "../../domains/reporting/statistics/statistics-filters-core.js";
import { intervalSignature } from "../../domains/reporting/statistics/statistics-intervals-core.js";
import { fullDate } from "../../domains/calendar/dates-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

const UNIT_LABELS = Object.freeze({
  [TIMELINE_PERIOD.DAY]: "StatsDay",
  [TIMELINE_PERIOD.WEEK]: "StatsWeek",
  [TIMELINE_PERIOD.MONTH]: "StatsMonth",
  [TIMELINE_PERIOD.YEAR]: "StatsYear",
});

function unitLabel(choice) {
  return choice.span
    ? translate("StatsYears", { count: choice.span })
    : translate(UNIT_LABELS[choice.unit]);
}

function periodOptions(intervals) {
  return [
    {
      key: TIMELINE_PERIOD.AUTO,
      label: translate("StatsAuto", { unit: unitLabel(intervals.auto) }),
      selected: intervals.period === TIMELINE_PERIOD.AUTO,
    },
    ...intervals.choices.map((choice) => ({
      key: choice.unit,
      selected: intervals.period === choice.unit,
      disabled: choice.reason === INTERVAL_REASON.LIMIT,
      label:
        choice.reason === INTERVAL_REASON.LIMIT
          ? translate("StatsLimit" + choice.unit, { unit: unitLabel(choice) })
          : unitLabel(choice),
    })),
  ];
}

function ticks(calendar, choice) {
  const dateFormatter = reportDateFormatter(calendar);

  return new Map(
    choice.starts.map((start) => {
      const { year, month, day } = calendar.parts(start);
      const name = calendar.shortMonth?.(month) ?? calendar.months(year)[month - 1].slice(0, 3);
      const tick = {
        [TIMELINE_PERIOD.DAY]: day,
        [TIMELINE_PERIOD.WEEK]: day + " " + name,
        [TIMELINE_PERIOD.MONTH]: name,
        [TIMELINE_PERIOD.YEAR]: year,
        [TIMELINE_PERIOD.YEARS]: year + "–" + Math.min(choice.last, year + choice.span - 1),
      }[choice.unit];
      const dateLabel = dateFormatter?.format(start * 1000) ?? fullDate(calendar, start);

      return [start, { label: choice.unit === TIMELINE_PERIOD.YEARS ? tick : dateLabel, tick }];
    }),
  );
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
