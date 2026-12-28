import { SCHEDULE_MODE, PRESET } from "../../domains/scheduling/schedule-options-core.js";

export function readMonthDay(editor, calendar, draft) {
  if (draft.mode !== SCHEDULE_MODE.REPEAT || draft.preset !== PRESET.MONTHLY) return {};

  const input = editor.querySelector("[data-month-day]");

  input.max = calendar.maxMonthDay;
  if (input.dataset.calendar !== calendar.key) {
    input.dataset.calendar = calendar.key;
    delete input.dataset.edited;
    input.oninput = () => {
      input.dataset.edited = "true";
    };
  }
  if (input.dataset.edited) return { monthDay: input.valueAsNumber };

  const first = draft.startToday ? calendar.now() : draft.first;

  input.value = Number.isFinite(first) ? calendar.parts(first).day : "";

  return {};
}
