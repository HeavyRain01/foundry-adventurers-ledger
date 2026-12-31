import { worldEventSeconds } from "../../../domains/calendar/game-time-core.js";

export function worldCalendar(calendar, api) {
  const { hoursPerDay, minutesPerHour, secondsPerMinute } = calendar.days;
  const duration = hoursPerDay * minutesPerHour * secondsPerMinute;
  const configured = calendar.monthsArray ?? calendar.months.values;
  const monthless = calendar.isMonthless ?? !configured.length;
  const months = monthless ? [{ name: calendar.name }] : configured;
  const frame = calendarFrame(calendar, configured, duration);

  return {
    ...frame,
    monthless,
    identity: calendar.metadata?.id ?? calendar.name,
    at: worldDayStart(calendar, api, calendar.years.yearZero ?? 0, duration, months),
    months: () => months.map((monthData) => game.i18n.localize(monthData.name)),
    shortMonth: (month) =>
      game.i18n.localize(months[month - 1].abbreviation || months[month - 1].name),
    parts: (time) => worldParts(calendar, api, time, duration, months, frame.weekLength),
  };
}

export function calendarFrame(calendar, configured, duration) {
  const { minutesPerHour, secondsPerMinute } = calendar.days;
  const days = calendar.weekdaysArray ?? Object.values(calendar.days.values ?? {});
  const weekLength = calendar.daysInWeek || days.length || 7;

  return {
    weekLength,
    maxMonthDay: Math.max(
      0,
      ...configured.flatMap((month) => [month.days, month.leapDays ?? month.days]),
    ),
    clock: { day: duration, hour: minutesPerHour * secondsPerMinute, minute: secondsPerMinute },
    workdays: calendarWorkdays(days),
    weekdays: days.map((day) => game.i18n.localize(day.name)),
    label: game.i18n.localize(calendar.name),
    eventTime: worldEventSeconds,
    now: () => game.time.worldTime,
    addDays: (time, days) => time + days * duration,
  };
}

export function calendarWorkdays(days) {
  if (days.some((day) => day.isRestDay))
    return days.flatMap((day, index) => (day.isRestDay ? [] : [index]));
  if (days.length !== 7) return [];

  const weekend = days
    .map((day, index) => (/saturday|sunday/i.test(day.name) ? index : -1))
    .filter((index) => index >= 0);

  if (weekend.length !== 2) return [];

  return days.map((day, index) => index).filter((index) => !weekend.includes(index));
}

function worldDayStart(calendar, api, offset, duration, months) {
  return (year, month, day) => {
    const internal = year - offset;

    if (api)
      return calendar.componentsToTime({ year: internal, month: month - 1, dayOfMonth: day - 1 });

    // Foundry 14.369's two conversion methods can disagree by a day near a leap
    // boundary. Anchor inside the displayed year and count back to its start.
    const anchor = calendar.componentsToTime({ year: internal, day: 2 });
    const parts = calendar.timeToComponents(anchor);
    const first = anchor - parts.day * duration;
    const leap = parts.leapYear;
    const before = months
      .slice(0, month - 1)
      .reduce(
        (sum, monthData) => sum + (leap ? (monthData.leapDays ?? monthData.days) : monthData.days),
        0,
      );

    return first + (before + day - 1) * duration;
  };
}

function worldComponents(calendar, api, time, duration, months) {
  const date = calendar.timeToComponents(time);

  if (api || date.day !== 0 || !date.leapYear) return date;

  // Foundry can label the final leap-year day as the first day of the next year.
  const prior = calendar.timeToComponents(time - duration);
  const length = months[prior.month]?.leapDays ?? months[prior.month]?.days;

  if (!prior.leapYear || prior.dayOfMonth + 1 >= length) return date;

  return {
    ...prior,
    day: prior.day + 1,
    dayOfMonth: prior.dayOfMonth + 1,
    dayOfWeek: date.dayOfWeek,
  };
}

function worldParts(calendar, api, time, duration, months, weekLength) {
  const date = worldComponents(calendar, api, time, duration, months);

  return {
    year: date.year + (calendar.years.yearZero ?? 0),
    month: date.month + 1,
    day: date.dayOfMonth + 1,
    weekday: ((date.dayOfWeek % weekLength) + weekLength) % weekLength,
  };
}

// A schedule stores the source ID first, followed by the rules that anchor its dates.
export function calendarId(identity) {
  if (typeof identity !== "string" || !identity.startsWith("[")) return identity;
  try {
    const [identifier] = JSON.parse(identity);

    return typeof identifier === "string" ? identifier : undefined;
  } catch {
    return undefined;
  }
}
