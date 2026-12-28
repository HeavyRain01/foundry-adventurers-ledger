import { CALENDAR_UNIT } from "../../calendar/periods-core.js";

export const REPORT_MODE = Object.freeze({
  PAYMENTS: "payments",
  REWARDS: "rewards",
});

export const REPORT_GROUP = Object.freeze({
  CATEGORY: "category",
  TYPE: "type",
  PLACE: "place",
  USER: "user",
  ACTOR: "actor",
});

export const QUOTE_ORIGIN = Object.freeze({
  SERVICE: "service",
  CUSTOM: "custom",
});

export const TIMELINE_PERIOD = Object.freeze({
  AUTO: "auto",
  ...CALENDAR_UNIT,
  YEARS: "years",
});

export const INTERVAL_REASON = Object.freeze({
  LIMIT: "limit",
  WIDTH: "width",
});
