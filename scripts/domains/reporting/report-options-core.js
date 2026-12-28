// The serialized range names predate the range labels. Keep the picker order stable.
export const REPORT_RANGE = Object.freeze({
  LAST_7_DAYS: "day",
  LAST_4_WEEKS: "week",
  LAST_3_MONTHS: "month",
  PAST_YEAR: "year",
  CUSTOM: "custom",
  LIFETIME: "lifetime",
});

// A concrete currency key is also valid. These are the two special preferences.
export const CURRENCY_DISPLAY = Object.freeze({
  SEPARATE: "separate",
  WORLD: "world",
});
