export const PLAYER_ALERT = Object.freeze({ NOTIFY: "notify", OPEN: "open" });

export const REMINDER_EVENT = "reminder";

export const SHARED_REMINDER = "remind";

export const DELIVERY_OPTION = Object.freeze({
  ISSUED: "ledgerIssued",
  REMINDER: "ledgerReminder",
});

export const REMINDER_ERROR = Object.freeze({
  AUTHORITY: "ReminderRequiresActiveGM",
  UNAVAILABLE: "ReminderUnavailable",
  INVALID: "InvalidReminder",
  RETRY: "ReminderRetry",
  STALE: "Shared.Stale",
});
