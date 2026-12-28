import { HISTORY_OUTCOME } from "../domains/reporting/history/history-options-core.js";
import { historyStatus } from "../domains/reporting/history/history-core.js";
import { REMINDER_EVENT } from "../domains/notifications/notification-options-core.js";
import { elapsedGameSeconds } from "../domains/notifications/reminder-core.js";
import { statusEvents } from "../invoices/status-history-core.js";
import { translate } from "../infrastructure/foundry/client-messages.js";
import { elapsedText } from "../domains/notifications/reminder-format-core.js";
import { selectedDates } from "./notifications/reminder-dates.js";
import { statusText } from "./invoice-windows.js";

const eventLabels = {
  created: "EventCreated",
  viewed: "EventViewed",
  partiallyFulfilled: "PartiallyPaid",
  fulfilled: "Paid",
  declined: "Denied",
  [REMINDER_EVENT]: "EventReminder",
  paymentReview: "EventPaymentReview",
  paymentRecovered: "EventPaymentRecovered",
  responseIneligible: "Ineligible",
};

function eventLabel(event) {
  const status = event.type === "responseIneligible" ? "ineligible" : event.status;

  if (!game.user.isGM && historyStatus(status) === HISTORY_OUTCOME.PAYMENT_ISSUE)
    return translate("HistoryPaymentIssue");

  return event.type === "paymentRejected"
    ? statusText(event.status)
    : translate(eventLabels[event.type]);
}

function durationText(event) {
  const real = elapsedText(event.timestamp - event.reference.timestamp, game.i18n.lang);
  const seconds = elapsedGameSeconds(event);

  return seconds === undefined
    ? real
    : translate("ReminderClocks", { real, game: elapsedText(seconds * 1000, game.i18n.lang) });
}

export function displayStatusEvent(event) {
  const formatter = new Intl.DateTimeFormat(game.i18n.lang, {
    dateStyle: "medium",
    timeStyle: "long",
  });

  return {
    ...event,
    label: eventLabel(event),
    selectedDates: selectedDates(event.times),
    dateTime: new Date(event.timestamp).toISOString(),
    date: formatter.format(event.timestamp),
    gameDate:
      event.gameTime?.version === 1 &&
      translate("EventGameTime", {
        date: event.gameTime.display,
        calendar: event.gameTime.calendarLabel,
        provider: event.gameTime.providerLabel,
      }),
    userId: event.userId,
    user: game.users.get(event.userId)?.name ?? event.userId,
    elapsed:
      event.reference &&
      translate("ReminderElapsed", {
        duration: durationText(event),
        event: eventLabel(event.reference),
        date: formatter.format(event.reference.timestamp),
      }),
  };
}

export function displayStatusHistory(invoice) {
  return statusEvents(invoice).map(displayStatusEvent);
}
