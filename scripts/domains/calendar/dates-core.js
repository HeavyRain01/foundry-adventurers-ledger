export function dateValue(calendar, time) {
  const { year, month, day } = calendar.parts(time);

  return [
    String(year).padStart(4, "0"),
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");
}

function validDay(calendar, year, month, day) {
  if (!Number.isSafeInteger(year) || !Number.isSafeInteger(day)) return;
  if (month < 1 || month > calendar.months(year).length || day < 1) return;

  const time = calendar.at(year, month, day);

  if (!Number.isFinite(time)) return;

  const actual = calendar.parts(time);

  if (actual.year === year && actual.month === month && actual.day === day) return time;
}

export function parseDate(calendar, text) {
  const numeric = /^(-?\d+)-(\d{1,2})-(\d{1,2})$/.exec(text.trim());

  if (numeric) return validDay(calendar, ...numeric.slice(1).map(Number));

  const named = /^(\d+)\s+(.+)\s+(-?\d+)$/.exec(text.trim());

  if (!named) return;

  const year = Number(named[3]);
  const month = calendar
    .months(year)
    .findIndex((name) => name.toLocaleLowerCase() === named[2].toLocaleLowerCase());

  return validDay(calendar, year, month + 1, Number(named[1]));
}

export function suggestedDates(calendar, text, year) {
  const match = /^(\d+)\s+([^\d]+?)$|^([^\d]+?)\s+(\d+)$/.exec(text.trim());

  if (!match) return [];

  const prefix = (match[2] ?? match[3]).trim().toLocaleLowerCase();
  const day = Number(match[1] ?? match[4]);

  return calendar.months(year).flatMap((name, index) => {
    if (!name.toLocaleLowerCase().startsWith(prefix)) return [];

    const time = validDay(calendar, year, index + 1, day);

    return time === undefined ? [] : [time];
  });
}

export function fullDate(calendar, time) {
  const { year, month, day } = calendar.parts(time);

  return [day, calendar.months(year)[month - 1], year].join(" ");
}

export function endpointValue(calendar, time) {
  return calendar.native
    ? dateValue(calendar, time)
    : (calendar.formatInput?.(time) ?? fullDate(calendar, time));
}

export function readEndpoint(calendar, text) {
  return calendar.parseInput ? calendar.parseInput(text) : parseDate(calendar, text);
}
