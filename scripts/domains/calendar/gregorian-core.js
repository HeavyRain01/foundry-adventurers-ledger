function names(locale, field, count, label) {
  return Array.from({ length: count }, (unused, index) => {
    const sample =
      field === "month"
        ? new Date(Date.UTC(2000, index, 1))
        : new Date(Date.UTC(2024, 0, index + 1));
    const format = (language) =>
      sample.toLocaleString(language, { [field]: "long", timeZone: "UTC" });

    return label?.(format("en-US")) || format(locale);
  });
}

/** Gregorian calendar math in seconds. UTC clocks use an origin in milliseconds and a year offset. */
export function gregorianCalendar(locale, options = {}) {
  const { origin = 0, offset = 0, utc = false, monthLabel, weekdayLabel } = options;
  const months = names(locale, "month", 12, monthLabel);

  return {
    native: !utc,
    weekLength: 7,
    maxMonthDay: 31,
    workdays: [0, 1, 2, 3, 4],
    weekdays: names(locale, "weekday", 7, weekdayLabel),
    clock: { day: 86400, hour: 3600, minute: 60 },
    months: () => months,
    ...gregorianDays(origin, utc ? "UTC" : "", offset),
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
