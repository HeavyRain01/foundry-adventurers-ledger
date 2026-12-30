import { SCHEDULE_MODE, PRESET } from "../../domains/scheduling/schedule-options-core.js";
import { dayStart } from "../../domains/calendar/periods-core.js";
import { fullDate, parseDate } from "../../domains/calendar/dates-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

const DEFAULT_ONCE_TIME = "09:00";

function clockText(calendar) {
  const now = calendar.now(),
    elapsed = now - dayStart(calendar, now);

  return [
    Math.floor(elapsed / calendar.clock.hour),
    Math.floor((elapsed % calendar.clock.hour) / calendar.clock.minute),
  ]
    .map((unit) => String(unit).padStart(2, "0"))
    .join(":");
}

function switchMode(inputs, calendar, mode, state) {
  if (calendar.key !== state.key) {
    state.saved.clear();
    state.active = undefined;
    state.key = calendar.key;
  }
  if (state.active !== mode) {
    if (state.active)
      state.saved.set(state.active, {
        date: inputs.first.value,
        time: inputs.time.value,
        firstEdited: state.firstEdited,
      });

    const previous = state.saved.get(mode);

    inputs.first.value =
      previous?.date ??
      (mode === SCHEDULE_MODE.ONCE ? fullDate(calendar, calendar.addDays(calendar.now(), 1)) : "");
    inputs.time.value = previous?.time ?? (mode === SCHEDULE_MODE.ONCE ? DEFAULT_ONCE_TIME : "");
    state.firstEdited = previous?.firstEdited ?? false;
    if (!state.active) {
      inputs.second.value = fullDate(
        calendar,
        calendar.addDays(calendar.now(), calendar.weekLength),
      );
      state.repeatEdited = false;
    }
    state.active = mode;
  }
}

export function startClockFields(inputs) {
  const state = { saved: new Map(), firstEdited: false, repeatEdited: false };

  inputs.time.addEventListener("input", () => {
    state.firstEdited = Boolean(inputs.time.value);
  });
  inputs.repeat.addEventListener("input", () => {
    state.repeatEdited = Boolean(inputs.repeat.value);
  });

  return (calendar, mode) => {
    if (!calendar || mode === SCHEDULE_MODE.NOW) return;
    switchMode(inputs, calendar, mode, state);

    const standard =
      calendar.clock.day / calendar.clock.hour === 24 &&
      calendar.clock.hour / calendar.clock.minute === 60;

    inputs.time.type = inputs.repeat.type = standard ? "time" : "text";
    inputs.first.placeholder = mode === SCHEDULE_MODE.REPEAT ? translate("ScheduleNow") : "";
    if (mode === SCHEDULE_MODE.REPEAT && !state.firstEdited)
      inputs.time.value = clockText(calendar);
    if (mode === SCHEDULE_MODE.REPEAT && !state.repeatEdited)
      inputs.repeat.value = inputs.time.value;

    return state;
  };
}

function units(input) {
  const match = /^(\d{1,3}):(\d{2})$/.exec(input.value);

  return match ? match.slice(1).map(Number) : [NaN, NaN];
}

export function readTiming(inputs, calendar, mode, preset, edited) {
  const repeats = mode === SCHEDULE_MODE.REPEAT;
  const [hour, minute] = units(inputs.time);
  const [repeatHour, repeatMinute] = units(inputs.repeat);
  const followClock = repeats && !edited.firstEdited;
  const split = repeats && preset !== PRESET.HOURLY && edited.repeatEdited;

  return {
    first: parseDate(calendar, inputs.first.value),
    second: parseDate(calendar, inputs.second.value),
    startToday: repeats && !inputs.first.value.trim(),
    followClock,
    ...(!followClock && { hour, minute }),
    ...(split && { repeatHour, repeatMinute }),
    installments:
      repeats && (inputs.count.value || inputs.count.validity.badInput)
        ? inputs.count.valueAsNumber
        : null,
  };
}
