import { PRESET } from "./schedule-options-core.js";
import { daysInMonth } from "../calendar/periods-core.js";
import { nextDue } from "./recurrence-core.js";

// Bound iterative previews for calendars where a fixed-size jump is impossible.
const MAX_ITERATED_INSTALLMENTS = 10000;

function irregularLast(calendar, rule, second, steps) {
  if (steps > MAX_ITERATED_INSTALLMENTS) return NaN;

  let time = second;

  for (let index = 0; index < steps; index++) time = nextDue(calendar, rule, time);

  return time;
}

function monthlyLast(calendar, rule, second, steps) {
  const { year, month } = calendar.parts(second);
  const months = calendar.months(year).length;
  const index = month - 1 + steps;
  const targetYear = year + Math.floor(index / months);

  if (!Number.isSafeInteger(targetYear * calendar.clock.day * months)) return NaN;

  const targetMonth = (index % months) + 1;
  const end = daysInMonth(calendar, targetYear, targetMonth, months);

  return calendar.at(targetYear, targetMonth, Math.min(rule.anchor, end)) + rule.offset;
}

function workingDayLast(calendar, second, steps, weekdays) {
  const perWeek = weekdays.length;
  let time = calendar.addDays(second, Math.floor(steps / perWeek) * calendar.weekLength);

  if (!Number.isSafeInteger(Math.floor(time))) return NaN;

  let remaining = steps % perWeek;

  for (let days = 0; remaining > 0 && days < calendar.weekLength; days++) {
    time = calendar.addDays(time, 1);
    if (weekdays.includes(calendar.parts(time).weekday)) remaining--;
  }

  return remaining ? NaN : time;
}

export function finalInstallment(calendar, rule, first, second, count) {
  if (count === 1) return first;

  const steps = count - 2;

  if (
    (calendar.variableMonths && rule.kind === PRESET.MONTHLY) ||
    (calendar.irregularWeek && rule.kind === PRESET.WEEKDAYS)
  )
    return irregularLast(calendar, rule, second, steps);
  if (rule.kind === PRESET.MONTHLY) return monthlyLast(calendar, rule, second, steps);
  if (rule.kind === PRESET.WEEKDAYS)
    return workingDayLast(calendar, second, steps, rule.weekdays ?? calendar.workdays);

  const interval =
    rule.kind === PRESET.HOURLY ? calendar.clock.hour : rule.days * calendar.clock.day;

  return second + steps * interval;
}
