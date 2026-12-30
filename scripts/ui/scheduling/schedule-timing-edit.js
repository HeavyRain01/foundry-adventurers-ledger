import {
  SCHEDULE_MODE,
  PRESET,
  timerMode,
} from "../../domains/scheduling/schedule-options-core.js";
import { nextInstallment } from "../../domains/scheduling/schedule-core.js";
import { dayStart } from "../../domains/calendar/periods-core.js";
import { fullDate } from "../../domains/calendar/dates-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

function setClock(field, seconds, clock) {
  const units = [
    Math.floor(seconds / clock.hour),
    Math.floor((seconds % clock.hour) / clock.minute),
  ];

  field.value = units.map((unit) => String(unit).padStart(2, "0")).join(":");
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

export function fillTiming(host, timer, calendar) {
  const preset = host.querySelector('[data-presets] [value="' + timer.preset + '"]');

  if (preset) preset.checked = true;

  const mode = host.querySelector('[data-schedule-mode] [value="' + timerMode(timer) + '"]');

  mode.checked = true;
  mode.dispatchEvent(new Event("change", { bubbles: true }));
  host.querySelector("[data-date=first] input").value = fullDate(calendar, timer.due);

  const next =
    timer.preset === SCHEDULE_MODE.ONCE ? null : (nextInstallment(calendar, timer) ?? timer.second);

  if (Number.isFinite(next))
    host.querySelector("[data-date=second] input").value = fullDate(calendar, next);
  setClock(
    host.querySelector("[data-clock]"),
    timer.due - dayStart(calendar, timer.due),
    calendar.clock,
  );
  setClock(host.querySelector("[data-repeat-clock]"), timer.rule.offset, calendar.clock);
  for (const field of host.querySelectorAll("[data-repeat-days] input"))
    if (timer.rule.weekdays) field.checked = timer.rule.weekdays.includes(Number(field.value));
  if (timer.preset === PRESET.MONTHLY) {
    const day = host.querySelector("[data-month-day]");

    day.value = timer.rule.anchor;
    day.dispatchEvent(new Event("input", { bubbles: true }));
  }
  host.querySelector("[data-installments]").value = timer.installments ?? "";

  const choice = host.querySelector("[data-interpret] select");

  choice.value = timer.rule.kind;
  choice.dispatchEvent(new Event("change", { bubbles: true }));
}

export function editTiming(host, record, read, scheduleCalendar) {
  const manual = host.querySelector("[data-manual-days]");
  const calendar = scheduleCalendar(),
    timer = record.timer;
  const original = () => savedTiming(timer);
  const radios = host.querySelector("[data-schedule-mode]");
  const now = radios.querySelector('[value="' + SCHEDULE_MODE.NOW + '"]');

  lockStyle(radios, timer);

  if (!timer) {
    manual.parentElement.hidden = false;
    manual.value = record.days;
    now.nextElementSibling.textContent = translate("GroupManual");
  } else if (calendar?.key === timer.key && Number.isFinite(timer.due))
    fillTiming(host, timer, calendar);
  else {
    radios.disabled = true;
    host.querySelector("[data-schedule-editor]").hidden = true;

    return original;
  }

  const changed = watchTiming(host, manual, now);

  return () => {
    if (!timer && now.checked)
      return manual.checkValidity()
        ? { draft: { manualDays: manual.valueAsNumber }, label: translate("GroupManual") }
        : { error: "InvalidSeries" };

    return changed() ? read() : original();
  };
}

function watchTiming(host, manual, now) {
  let dirty = false;

  for (const type of ["input", "change"])
    host.addEventListener(type, (event) => {
      if (!event.target.closest("[data-manual-days], [data-schedule-mode], [data-schedule-editor]"))
        return;
      dirty = true;
      manual.parentElement.hidden = !now.checked;
    });

  return () => dirty;
}

function savedTiming(timer) {
  return { draft: { preserve: true }, label: timer?.label || translate("GroupManual") };
}

function lockStyle(radios, timer) {
  const style = timerMode(timer);

  radios.disabled = true;
  radios.querySelector("legend").textContent = translate("FixedScheduleStyle");
  for (const radio of radios.querySelectorAll("input")) {
    radio.checked = radio.value === style;
    radio.parentElement.hidden = !radio.checked;
  }
}
