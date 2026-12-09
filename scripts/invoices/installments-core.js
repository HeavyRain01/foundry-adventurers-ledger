export function dayStart(calendar, time) {
  const { year, month, day } = calendar.parts(time);
  return calendar.at(year, month, day);
}

function monthlyLast(calendar, rule, second, steps) {
  const { year, month } = calendar.parts(second);
  const months = calendar.months(year).length;
  const index = month - 1 + steps;
  const targetYear = year + Math.floor(index / months);
  if (!Number.isSafeInteger(targetYear * calendar.clock.day * months)) return NaN;
  const targetMonth = (index % months) + 1;
  const next =
    targetMonth === months
      ? calendar.at(targetYear + 1, 1, 1)
      : calendar.at(targetYear, targetMonth + 1, 1);
  const end = calendar.parts(calendar.addDays(next, -1)).day;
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
  if (rule.kind === "monthly") return monthlyLast(calendar, rule, second, steps);
  if (rule.kind === "weekdays")
    return workingDayLast(calendar, second, steps, rule.weekdays ?? calendar.workdays);
  const interval = rule.kind === "hourly" ? calendar.clock.hour : rule.days * calendar.clock.day;
  return second + steps * interval;
}

export function clockOffset(calendar, hour, minute) {
  const clock = calendar.clock;
  if (
    !Number.isInteger(hour) ||
    hour < 0 ||
    hour >= clock.day / clock.hour ||
    !Number.isInteger(minute) ||
    minute < 0 ||
    minute >= clock.hour / clock.minute
  )
    return NaN;
  return hour * clock.hour + minute * clock.minute;
}
