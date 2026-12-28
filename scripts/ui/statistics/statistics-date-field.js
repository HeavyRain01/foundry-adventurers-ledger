import { LISTBOX_COMMAND } from "../../input/navigation-core.js";
import {
  dateValue,
  fullDate,
  parseDate,
  suggestedDates,
} from "../../invoices/statistics-dates-core.js";
import { observe, translate } from "../dialogs.js";
import { dateFieldCommand } from "../../input/native-controls.js";
import { openDateWheel } from "../world-date-wheel.js";

export function endpointValue(calendar, time) {
  return calendar.native
    ? dateValue(calendar, time)
    : (calendar.formatInput?.(time) ?? fullDate(calendar, time));
}

export function readEndpoint(calendar, text) {
  return calendar.parseInput ? calendar.parseInput(text) : parseDate(calendar, text);
}

function suggestionList(calendar, input, year) {
  const today = calendar.now();
  const matches = (calendar.suggest ?? suggestedDates.bind(null, calendar))(input.value, year);

  return [
    ...matches.map((time) => ({ time, label: endpointValue(calendar, time) })),
    { time: today, label: translate("StatsToday", { date: endpointValue(calendar, today) }) },
  ];
}

function bindSuggestions(field, calendar, initialTime) {
  const input = field.querySelector("input"),
    list = field.querySelector("[data-suggestions]");
  let year = calendar.parts(initialTime).year;

  input.addEventListener("focus", () => {
    const draft = readEndpoint(calendar, input.value);

    if (Number.isFinite(draft)) year = calendar.parts(draft).year;
  });

  const choose = (time) => {
    input.value = endpointValue(calendar, time);
    year = calendar.parts(time).year;
    input.focus();
    hideSuggestions(list);
  };
  const refresh = () => {
    const typed = readEndpoint(calendar, input.value);

    if (Number.isFinite(typed)) year = calendar.parts(typed).year;

    const options = suggestionList(calendar, input, year);

    renderSuggestions(list, options, choose);
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    markOption(list, 0);
  };

  input.addEventListener("input", refresh);
  input.addEventListener("keydown", (event) => navigateOptions(event, list, refresh));
  input.addEventListener("blur", () => {
    hideSuggestions(list);
  });
}

function markOption(list, index) {
  const buttons = Array.from(list.querySelectorAll("button"));

  buttons.forEach((button, position) => {
    button.classList.toggle("is-active", position === index);
    button.setAttribute("aria-selected", String(position === index));
  });
  list.parentElement
    .querySelector("input")
    .setAttribute("aria-activedescendant", buttons[index].id);
}

function navigateOptions(event, list, refresh) {
  const command = dateFieldCommand(event);

  if (!command || (list.hidden && command !== LISTBOX_COMMAND.NEXT)) return;
  event.preventDefault();
  event.stopPropagation();
  if (list.hidden) return refresh();

  const buttons = Array.from(list.querySelectorAll("button"));
  const index = buttons.findIndex((button) => button.classList.contains("is-active"));

  if (command === LISTBOX_COMMAND.ACCEPT) buttons[index]?.click();
  else if (command === LISTBOX_COMMAND.CLOSE) hideSuggestions(list);
  else
    markOption(
      list,
      (index + (command === LISTBOX_COMMAND.NEXT ? 1 : -1) + buttons.length) % buttons.length,
    );
}

export function bindDateField(field, calendar, time, dialog) {
  const input = field.querySelector("input");
  const picker = field.querySelector("[data-pick]");

  input.oninput = () => {
    field.querySelector("[data-error]").textContent = "";
    input.removeAttribute("aria-invalid");
  };
  picker.onclick = () =>
    observe(
      openDateWheel(
        dialog,
        picker,
        calendar,
        readEndpoint(calendar, input.value) ?? time,
        (selected) => {
          input.value = endpointValue(calendar, selected);
          input.oninput();
        },
      ),
    );
  if (field.querySelector("[data-suggestions]")) bindSuggestions(field, calendar, time);
}

function renderSuggestions(list, options, choose) {
  list.querySelectorAll("button").forEach((button) => button.remove());
  for (const { time, label } of options) {
    const button = list.querySelector("template").content.firstElementChild.cloneNode(true);

    button.id = list.id + "-" + list.childElementCount;
    button.textContent = label;
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.onclick = () => choose(time);
    list.append(button);
  }
}

function hideSuggestions(list) {
  list.hidden = true;

  const input = list.parentElement.querySelector("input");

  input.setAttribute("aria-expanded", "false");
  input.removeAttribute("aria-activedescendant");
}
