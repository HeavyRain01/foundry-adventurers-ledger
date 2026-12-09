import { historyStatus } from "../invoices/history-core.js";
import { reminderReference, statusEvents } from "../invoices/status-history-core.js";
import { bindDescriptions, descriptionExcerpt, readDescription } from "./descriptions.js";
import { dialog, reportError, translate } from "./dialogs.js";
import { statusText } from "./invoice-windows.js";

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

function elapsedText(milliseconds) {
  const units = [
    [86400, "day"],
    [3600, "hour"],
    [60, "minute"],
    [1, "second"],
  ];
  const seconds = Math.floor(milliseconds / 1000);
  const [size, unit] = units.find(([size]) => seconds >= size) ?? units.at(-1);
  return new Intl.NumberFormat(game.i18n.lang, { style: "unit", unit, unitDisplay: "long" }).format(
    Math.floor(seconds / size),
  );
}

export function displayStatusEvent(event) {
  const formatter = new Intl.DateTimeFormat(game.i18n.lang, {
    dateStyle: "medium",
    timeStyle: "long",
  });
  return {
    ...event,
    label: eventLabel(event),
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
        duration: elapsedText(event.timestamp - event.reference.timestamp),
        event: eventLabel(event.reference),
        date: formatter.format(event.reference.timestamp),
      }),
  };
}

export function displayStatusHistory(invoice) {
  return statusEvents(invoice).map(displayStatusEvent);
}

function sendReminderButton(invoice, send, updated) {
  let sending = false;
  const reminderId = crypto.randomUUID();
  return {
    action: "send",
    label: translate("SendReminder"),
    async callback(event, button, application) {
      if (sending) return;
      sending = true;
      try {
        const options = Object.fromEntries(new FormData(button.form));
        const { error, invoice: next } = await send(invoice.id, {
          ...options,
          ...readDescription(button.form),
          reminderId,
        });
        if (error) return ui.notifications.warn(translate(error));
        await application.close();
        ui.notifications.info(translate("ReminderSent"));
        await updated(next);
      } catch (error) {
        reportError(error);
      } finally {
        sending = false;
      }
    },
  };
}

export function openReminderForm(invoice, send, updated) {
  return dialog(
    "reminder-form",
    translate("SendReminder"),
    {
      ...invoice.snapshot,
      description: descriptionExcerpt(
        invoice.snapshot.description,
        invoice.snapshot.descriptionFormat,
      ),
      hasIssue: Boolean(reminderReference(invoice, "issue")),
      hasLatest: Boolean(reminderReference(invoice, "latest")),
      denied: invoice.status === "denied",
    },
    [
      sendReminderButton(invoice, send, updated),
      {
        action: "cancel",
        label: translate("Close"),
        default: true,
        callback: (event, button, application) => application.close(),
      },
    ],
    {
      form: { closeOnSubmit: false },
      classes: ["invoices-dialog"],
      render: (event, application) => bindDescriptions(application.element),
    },
  );
}
