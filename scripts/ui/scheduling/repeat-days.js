import { SCHEDULE_MODE, PRESET } from "../../domains/scheduling/schedule-options-core.js";

const WEEKDAY_ABBREVIATION_LENGTH = 3;

export function displayRepeatDays(editor, calendar, active) {
  const picker = editor.querySelector("[data-repeat-days]");

  picker.hidden = !active || !calendar?.weekdays?.length;
  if (picker.hidden || picker.dataset.calendar === calendar.key) return;

  const template = picker.querySelector("template");
  const options = calendar.weekdays.map((name, index) => {
    const label = template.content.firstElementChild.cloneNode(true);
    const input = label.querySelector("input");

    label.title = name;
    input.setAttribute("aria-label", name);
    input.value = String(index);
    input.checked = calendar.workdays?.includes(index) ?? false;
    label.querySelector("span").textContent = Array.from(name)
      .slice(0, WEEKDAY_ABBREVIATION_LENGTH)
      .join("");

    return label;
  });

  picker.querySelector(".invoices-repeat-days__options").replaceChildren(...options);
  picker.dataset.calendar = calendar.key;
}

export function repeatDayDraft(editor, mode, preset) {
  if (mode !== SCHEDULE_MODE.REPEAT || preset !== PRESET.WEEKDAYS) return {};

  const checked = editor.querySelectorAll("[data-repeat-days] input:checked");

  return { weekdays: Array.from(checked, (input) => Number(input.value)) };
}
