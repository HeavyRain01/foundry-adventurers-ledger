import { intervalLabel, preview, showFinal } from "./schedule-preview.js";
import { readMonthDay } from "./repeat-month-day.js";
import { displayRepeatDays, repeatDayDraft } from "./repeat-days.js";
import { dayStart } from "../domains/calendar/periods-core.js";
import { scheduleCalendar } from "../infrastructure/foundry/calendar/schedule-calendar.js";
import { presets, resolveSchedule } from "../invoices/schedule-core.js";
import { startClockFields, readTiming } from "./schedule-clocks.js";
import { fullDate, parseDate } from "../domains/calendar/dates-core.js";
import { openDateWheel } from "./calendar/world-date-wheel.js";
import { renderDialogContent } from "./templates/dom.js";
import { observe, translate } from "./dialogs.js";

function fields(editor) {
  return {
    first: editor.querySelector("[data-date=first] input"),
    second: editor.querySelector("[data-date=second] input"),
    time: editor.querySelector("[data-clock]"),
    repeat: editor.querySelector("[data-repeat-clock]"),
    count: editor.querySelector("[data-installments]"),
    choice: editor.querySelector("[data-interpret] select"),
  };
}

function interpret(editor, inputs, calendar, draft, choices) {
  inputs.choice.parentElement.hidden = !(choices?.length > 1);

  const values = choices ?? [];
  const days =
    (draft.second - (draft.startToday ? dayStart(calendar, calendar.now()) : draft.first)) /
    calendar.clock.day;
  const selected = inputs.choice.value;

  inputs.choice.replaceChildren(
    ...values.map(
      (option) =>
        new Option(
          option === "interval" ? intervalLabel(calendar, days) : translate("Schedule" + option),
          option,
        ),
    ),
  );
  if (values.includes(selected)) inputs.choice.value = selected;
}

function display(editor, mode, preset, calendar) {
  editor.querySelector("[data-unavailable]").hidden = Boolean(calendar);
  editor.querySelector("[data-schedule-details]").hidden = !mode || mode === "now" || !calendar;
  editor.querySelector("[data-repeat-time]").hidden = mode !== "repeat" || preset === "hourly";
  editor.querySelector(".invoices-installment-limit").hidden = mode !== "repeat";
  editor.querySelector("[data-time-caption]").textContent = translate(
    mode === "repeat" && !editor.hasAttribute("data-editing") ? "FirstInvoiceTime" : "ScheduleTime",
  );
  editor.querySelector("[data-presets]").hidden = mode !== "repeat";
  editor.querySelector("[data-date=second]").hidden = mode !== "repeat" || preset !== "custom";
  editor.querySelector("[data-repeat-month-day]").hidden =
    mode !== "repeat" || preset !== "monthly";
  displayRepeatDays(editor, calendar, mode === "repeat" && preset === "weekdays");
  editor.querySelector('[value="weekdays"]').disabled = !calendar?.weekdays?.length;
  for (const option of ["monthly", "monthStart", "monthEnd"])
    editor.querySelector('[value="' + option + '"]').disabled = Boolean(calendar?.monthless);
}

function renderDraft(editor, inputs, calendar, draft) {
  Object.assign(draft, readMonthDay(editor, calendar, draft));

  const schedule = resolveSchedule(calendar, draft);

  interpret(editor, inputs, calendar, draft, schedule.choices);

  const label = schedule.error
    ? translate(schedule.error)
    : preview(calendar, schedule, draft.startToday && draft.followClock);

  editor.querySelector("[data-schedule-summary]").textContent = label;

  const final = showFinal(editor, calendar, schedule);

  return schedule.error
    ? schedule
    : {
        draft: { ...draft, interpretation: inputs.choice.value },
        label: final ? label + "\n" + final : label,
      };
}

function unavailable(editor) {
  editor.querySelector("[data-schedule-summary]").textContent = translate("ScheduleUnavailable");
  editor.querySelector("[data-final-invoice]").hidden = true;

  return { error: "ScheduleUnavailable" };
}

function controller(host, editor) {
  const radios = host.querySelector("[data-schedule-mode]");
  const inputs = fields(editor);
  const clocks = startClockFields(inputs);
  let key;

  function refresh() {
    const mode = radios.querySelector(":checked")?.value;
    const calendar = scheduleCalendar();
    const preset = editor.querySelector("[data-presets] :checked").value;

    for (const radio of radios.querySelectorAll("input"))
      radio.disabled = disabledMode(host, radio.value, calendar);
    display(editor, mode, preset, calendar);
    if (!mode) return { error: "Guided.ChooseTiming" };
    if (calendar && (!key || mode === "now")) key = calendar.key;
    if (mode === "now") return { mode };
    if (!calendar || calendar.key !== key) return unavailable(editor);

    const draft = {
      mode,
      preset,
      key,
      ...repeatDayDraft(editor, mode, preset),
      interpretation: inputs.choice.value,
      ...readTiming(inputs, calendar, mode, preset, clocks(calendar, mode)),
    };

    return renderDraft(editor, inputs, calendar, draft);
  }

  bindFields(host, editor, radios, refresh);
  refresh();

  return refresh;
}

function bindFields(host, editor, radios, refresh) {
  for (const radio of radios.querySelectorAll("input")) radio.name = radios.id;
  for (const field of editor.querySelectorAll("[data-date]")) {
    const button = field.querySelector("button"),
      input = field.querySelector("input");

    button.onclick = () => {
      const calendar = scheduleCalendar();

      if (calendar)
        observe(
          openDateWheel(
            editor,
            button,
            calendar,
            parseDate(calendar, input.value) ?? calendar.now(),
            (time) => {
              input.value = fullDate(calendar, time);
              input.dispatchEvent(new Event("input", { bubbles: true }));
            },
          ),
        );
    };
  }
  bindTimingRefresh(host, editor, radios, refresh);
}

function bindTimingRefresh(host, editor, radios, refresh) {
  host.addEventListener("focusin", (event) => {
    if (!editor.contains(event.target)) refresh();
  });
  radios.addEventListener("change", refresh);
  for (const event of ["input", "change"])
    host.addEventListener(event, ({ target }) => {
      if (editor.contains(target)) refresh();
      if (editor.contains(target) || radios.contains(target))
        host
          .querySelector("[data-transaction-fields] form")
          ?.dispatchEvent(new Event("invoicesTimingChanged"));
    });
}

export async function bindSchedule(host) {
  const group = crypto.randomUUID();

  host.querySelector("[data-schedule-mode]").id = group;

  const editor = host.querySelector("[data-schedule-editor]");
  const editing = !!host.querySelector("[data-schedule-discard]");

  editor.toggleAttribute("data-editing", editing);

  const dates = [
    { key: "first", label: translate(editing ? "ScheduleNext" : "ScheduleFirst") },
    { key: "second", label: translate(editing ? "ScheduleFollowing" : "ScheduleNext") },
  ];
  const options = presets.map((option) => ({
    value: option,
    label: translate("Schedule" + option),
    selected: option === "daily",
  }));

  editor.replaceChildren(
    ...(
      await renderDialogContent("schedule-editor", {
        dates,
        presets: options,
        group: group + "-preset",
      })
    ).children,
  );

  return controller(host, editor);
}

function disabledMode(host, mode, calendar) {
  return (
    (mode !== "now" && !calendar) || (mode === "repeat" && host.hasAttribute("data-shared-mode"))
  );
}
