import { renderDialogContent } from "./templates/dom.js";
import { translate } from "./dialogs.js";
import { wheelColumn } from "./world-date-wheel-column.js";

const numbers = (start, count) => Array.from({ length: count }, (unused, index) => start + index);

function models(calendar, date, yearStart) {
  const months = calendar.months(date.year);
  date.month = Math.min(date.month, months.length);
  const next =
    date.month === months.length
      ? calendar.at(date.year + 1, 1, 1)
      : calendar.at(date.year, date.month + 1, 1);
  const days = calendar.parts(calendar.addDays(next, -1)).day;
  date.day = Math.min(date.day, days);
  return {
    year: { start: yearStart, value: date.year, labels: numbers(yearStart, 101) },
    month: { start: 1, value: date.month, labels: months },
    day: { start: 1, value: date.day, labels: numbers(1, days) },
  };
}

function activate(wheel, calendar, date) {
  const columns = new Map();
  const yearWindow = () => Math.max(calendar.native ? 1 : -Infinity, date.year - 50);
  let yearStart = yearWindow();
  const paint = () => {
    if (date.year <= yearStart + 1 || date.year >= yearStart + 99) yearStart = yearWindow();
    const model = models(calendar, date, yearStart);
    for (const [key, column] of columns) column.paint(model[key]);
  };
  for (const list of wheel.querySelectorAll("[data-wheel]")) {
    const key = list.dataset.wheel;
    columns.set(
      key,
      wheelColumn(list, wheel.querySelector("template"), (position) => {
        if (date[key] === position) return;
        date[key] = position;
        paint();
      }),
    );
  }
  paint();
  return () => {
    for (const [key, column] of columns) date[key] = column.read();
    models(calendar, date, yearStart);
    return calendar.at(date.year, date.month, date.day);
  };
}

function place(wheel, parent) {
  const rect = parent.getBoundingClientRect();
  wheel.style.left =
    Math.max(
      0,
      Math.min(innerWidth - wheel.offsetWidth, rect.left + (rect.width - wheel.offsetWidth) / 2),
    ) + "px";
  wheel.style.top = Math.max(0, Math.min(innerHeight - wheel.offsetHeight, rect.top + 82)) + "px";
}

function wheelContext(calendar, title) {
  const keys = calendar.monthless ? ["year", "day"] : ["year", "month", "day"];
  const strings = {
    year: "StatsYear",
    month: "StatsMonth",
    day: calendar.monthless ? "WheelOrdinal" : "StatsDay",
  };
  const columns = keys.map((key) => ({
    key,
    label: translate(strings[key]),
    id: crypto.randomUUID(),
  }));
  return { title, columns };
}

export async function openDateWheel(parent, opener, calendar, time, accept) {
  const content = await renderDialogContent(
    "world-date-wheel",
    wheelContext(calendar, opener.ariaLabel),
  );
  if (!available(parent)) return;
  const wheel = content.firstElementChild;
  parent.append(wheel);
  wheel.showModal();
  place(wheel, parent);
  const selection = activate(wheel, calendar, { ...calendar.parts(time) });
  const close = () => {
    wheel.close();
    wheel.remove();
    opener.focus();
  };
  wheel.onkeydown = (event) => event.stopPropagation();
  wheel.oncancel = (event) => {
    event.preventDefault();
    close();
  };
  wheel.querySelector("[data-wheel-cancel]").onclick = close;
  wheel.querySelector("[data-wheel-done]").onclick = () => {
    accept(selection());
    close();
  };
  wheel.querySelector("[data-wheel]").focus();
}

function available(parent) {
  return (
    parent.isConnected &&
    (!parent.matches("dialog") || parent.open) &&
    !parent.querySelector(".invoices-world-date-wheel")
  );
}
