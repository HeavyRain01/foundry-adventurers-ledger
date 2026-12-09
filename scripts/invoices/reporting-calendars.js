function gregorianNames(locale, clock, theme) {
  return Array.from({ length: 12 }, (unused, index) => {
    const sample = new Date(Date.UTC(2000, index, 1));
    const month = (language) => sample.toLocaleString(language, { month: "long", timeZone: "UTC" });
    const key =
      theme?.Months?.[month("en-US")] ??
      (["IC", "AG"].includes(clock?.dateTheme) && CONFIG.PF2E.worldClock.AR.Months[month("en-US")]);
    return key ? game.i18n.localize(key) : month(locale);
  });
}
function gregorian(locale, clock) {
  const origin = clock?.worldCreatedOn.toMillis() ?? 0;
  const prefix = clock ? "UTC" : "";
  const theme = clock && CONFIG.PF2E.worldClock[clock.dateTheme];
  const offset = theme?.yearOffset ?? 0;
  const names = gregorianNames(locale, clock, theme);
  return {
    identity: clock
      ? [clock.dateTheme, origin, offset].join(":")
      : Intl.DateTimeFormat().resolvedOptions().timeZone,
    label: clock && game.i18n.localize("PF2E.SETTINGS.WorldClock.DateThemes." + clock.dateTheme),
    native: !clock,
    weekLength: 7,
    maxMonthDay: 31,
    workdays: [0, 1, 2, 3, 4],
    weekdays: gregorianWeekdays(locale, theme),
    clock: { day: 86400, hour: 3600, minute: 60 },
    months: () => names,
    now: () => (clock ? game.time.worldTime : Date.now() / 1000),
    eventTime: (event) =>
      clock
        ? worldSeconds(event)
        : Number.isFinite(event.timestamp)
          ? event.timestamp / 1000
          : undefined,
    ...gregorianDays(origin, prefix, offset),
  };
}

export const realCalendar = (locale) => gregorian(locale);
export const pf2eCalendar = () => gregorian(game.i18n.lang, game.pf2e.worldClock);
export const worldSeconds = (event) => event.worldSeconds ?? event.gameTime?.worldSeconds;

export function worldCalendar(calendar, api) {
  const { hoursPerDay, minutesPerHour, secondsPerMinute } = calendar.days;
  const duration = hoursPerDay * minutesPerHour * secondsPerMinute;
  const configured = calendar.monthsArray ?? calendar.months.values;
  const monthless = calendar.isMonthless ?? !configured.length;
  const months = monthless ? [{ name: calendar.name }] : configured;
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
    monthless,
    identity: calendar.metadata?.id ?? calendar.name,
    label: game.i18n.localize(calendar.name),
    at: worldDayStart(calendar, api, calendar.years.yearZero ?? 0, duration, months),
    eventTime: worldSeconds,
    now: () => game.time.worldTime,
    months: () => months.map((monthData) => game.i18n.localize(monthData.name)),
    shortMonth: (month) =>
      game.i18n.localize(months[month - 1].abbreviation || months[month - 1].name),
    parts: (time) => worldParts(calendar, api, time, duration, months, weekLength),
    addDays: (time, days) => time + days * duration,
  };
}

function gregorianDays(origin, prefix, offset) {
  const date = (time) => new Date(origin + time * 1000);
  const get = (date, field) => date["get" + prefix + field]();
  return {
    parts(time) {
      const instant = date(time);
      return {
        year: get(instant, "FullYear") + offset,
        month: get(instant, "Month") + 1,
        day: get(instant, "Date"),
        weekday: (get(instant, "Day") + 6) % 7,
      };
    },
    at(year, month, day) {
      const instant = new Date(0);
      instant["set" + prefix + "FullYear"](year - offset, month - 1, day);
      instant["set" + prefix + "Hours"](0, 0, 0, 0);
      return (instant.getTime() - origin) / 1000;
    },
    addDays(time, days) {
      const instant = date(time);
      instant["set" + prefix + "Date"](get(instant, "Date") + days);
      return (instant.getTime() - origin) / 1000;
    },
  };
}

function gregorianWeekdays(locale, theme) {
  return Array.from({ length: 7 }, (unused, index) => {
    const date = new Date(Date.UTC(2024, 0, index + 1));
    const weekday = (language) =>
      date.toLocaleString(language, { weekday: "long", timeZone: "UTC" });
    const key = theme?.Weekdays?.[weekday("en-US")];
    return key ? game.i18n.localize(key) : weekday(locale);
  });
}

function calendarWorkdays(days) {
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
