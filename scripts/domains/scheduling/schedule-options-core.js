// Values are saved on timers and used by the composer controls.
export const SCHEDULE_MODE = Object.freeze({ NOW: "now", ONCE: "once", REPEAT: "repeat" });

export const PRESET = Object.freeze({
  HOURLY: "hourly",
  DAILY: "daily",
  WEEKDAYS: "weekdays",
  WEEKLY: "weekly",
  MONTHLY: "monthly",
  MONTH_START: "monthStart",
  MONTH_END: "monthEnd",
  CUSTOM: "custom",
});

export const MONTHLY_PRESETS = Object.freeze([
  PRESET.MONTHLY,
  PRESET.MONTH_START,
  PRESET.MONTH_END,
]);

// A custom pair of dates can also resolve to a monthly rule.
export const INTERVAL = "interval";

export const MAX_MANUAL_DAYS = 3650;

export function timerMode(timer) {
  if (!timer) return SCHEDULE_MODE.NOW;

  return timer.preset === SCHEDULE_MODE.ONCE ? SCHEDULE_MODE.ONCE : SCHEDULE_MODE.REPEAT;
}
