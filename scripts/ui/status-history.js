import { bindReminderMessage } from "./reminder-message.js";
import { historyStatus } from "../invoices/history-core.js";
import {
  elapsedGameSeconds,
  reminderDetails,
  statusEvents,
} from "../invoices/status-history-core.js";
import { readDescription } from "./descriptions.js";
import { reviewIdentity } from "./transaction-review.js";
import { bindRecipientMedia } from "./recipient-invoice.js";
import { dialog, reportError, translate } from "./dialogs.js";
import { elapsedText } from "../invoices/reminder-format-core.js";
import { reminderFormContext, selectedDates } from "./reminder-dates.js";
import { statusText, windowContext } from "./invoice-windows.js";

const eventLabels = {
  created: "EventCreated",
  viewed: "EventViewed",
  partiallyFulfilled: "PartiallyPaid",
  fulfilled: "Paid",
  declined: "Denied",
  reminder: "EventReminder",
  paymentReview: "EventPaymentReview",
  paymentRecovered: "EventPaymentRecovered",
  responseIneligible: "Ineligible",
};

function eventLabel(event) {
  const status = event.type === "responseIneligible" ? "ineligible" : event.status;
  if (!game.user.isGM && historyStatus(status) === "paymentIssue")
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

export function feedback(application, key) {
  const error = application.element.querySelector("[data-reminder-error]");
  error.hidden = false;
  error.textContent = translate(key);
}

function delivery(invoice, send, updated) {
  let sending = false;
  return async (options, form, preview) => {
    if (sending) return;
    sending = true;
    const active = preview ?? form;
    active.element.inert = true;
    try {
      const outcome = await send(invoice.id, options);
      if (outcome.error) return feedback(active, outcome.error);
      await preview?.close();
      await form.close();
      ui.notifications.info(translate("ReminderSent"));
      await updated?.(outcome.invoice);
    } catch (error) {
      feedback(active, "ReminderRetry");
      reportError(error);
    } finally {
      if (active.element) active.element.inert = false;
      sending = false;
    }
  };
}

function reminderActions(action, label, callback) {
  return [
    {
      action,
      label: translate(label),
      default: true,
      callback: (event, button, app) => app.close(),
    },
    { action: "send", label: translate("ReminderSend"), callback },
  ];
}

export function reminderPreview(invoice, options, capture) {
  const clock = { timestamp: Date.now(), gameTime: capture() };
  const details = reminderDetails(invoice, options, clock);
  if (!details) return null;
  const reminder = displayStatusEvent({
    ...details,
    type: "reminder",
    ...clock,
    userId: game.user.id,
  });
  if (invoice.sharedReminder)
    return details.description && { sharedReminder: invoice.sharedReminder, reminders: [reminder] };
  return {
    ...windowContext(invoice, invoice.status === "denied", true),
    transactionReview: true,
    reminderReview: true,
    reminders: [reminder],
  };
}

function previewReminder(invoice, options, form, deliver, opener, capture) {
  const display = reminderPreview(invoice, options, capture);
  if (!display) return feedback(form, "InvalidReminder");
  return dialog(
    invoice.sharedReminder ? "reminder" : "invoice",
    translate("Review"),
    display,
    reminderActions("back", "BackToEdit", (event, button, app) => deliver(options, form, app)),
    {
      ...reviewIdentity(),
      render: (event, app) => !invoice.sharedReminder && bindRecipientMedia(app.element, invoice),
      form: { closeOnSubmit: false },
      close: () => opener.focus(),
    },
  );
}

export function openReminderForm(invoice, actions, updated) {
  const deliver = delivery(invoice, actions.sendReminder, updated);
  const options = reminderOptions();
  const buttons = reminderActions("cancel", "Cancel", (event, button, app) =>
    deliver(options(button.form), app),
  );
  buttons.splice(1, 0, {
    action: "review",
    type: "button",
    label: translate("Review"),
    callback: (event, button, app) =>
      previewReminder(invoice, options(button.form), app, deliver, button, actions.captureGameTime),
  });
  return showReminderForm(invoice, actions, buttons);
}

function showReminderForm(invoice, actions, buttons) {
  const opener = document.activeElement;
  return dialog(
    "reminder-form",
    translate("SendReminder"),
    {
      ...reminderFormContext(invoice, actions.captureGameTime),
      sharedReminder: invoice.sharedReminder,
    },
    buttons,
    {
      form: { closeOnSubmit: false },
      classes: ["invoices-dialog", "invoices-editor-dialog", "invoices-reminder-actions"],
      close: () => (opener?.isConnected ? opener.focus() : actions.returnFocus?.()),
      render: (event, app) =>
        bindReminderMessage(
          app.element,
          invoice.status,
          [invoice],
          invoice.sharedReminder?.suggestion,
        ),
    },
  );
}

export function reminderOptions() {
  const reminderId = crypto.randomUUID();
  return (form) => ({
    locale: game.i18n.lang,
    selections: [],
    ...readDescription(form),
    reminderId,
  });
}
