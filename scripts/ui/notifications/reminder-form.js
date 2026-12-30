import {
  REMINDER_EVENT,
  REMINDER_ERROR,
} from "../../domains/notifications/notification-options-core.js";
import { reminderDetails } from "../../domains/notifications/reminder-core.js";
import { reportError, translate } from "../../infrastructure/foundry/client-messages.js";
import { dialog } from "../blocks/dialog/dialogs.js";
import { readDescription } from "../blocks/rich-description/descriptions.js";
import { displayStatusEvent } from "../individual/status-history.js";
import { windowContext } from "../individual/invoice-windows.js";
import { reminderFormContext } from "./reminder-dates.js";
import { bindReminderMessage } from "./reminder-message.js";
import { rememberReminderOrigin, reminderReviewPage } from "./reminder-review.js";

export function feedback(application, key) {
  const error = application.element.querySelector("[data-reminder-error]");

  error.hidden = false;
  error.textContent = translate(key);
}

export function reminderView(form, preview, actions) {
  const active = preview ?? form;

  return {
    active: () => !!active.element?.isConnected && !!form.element?.isConnected,
    open: () => !!form.element?.isConnected,
    busy(inert) {
      if (active.element) active.element.inert = inert;
    },
    feedback(key, error) {
      feedback(active, key);
      if (error) reportError(error);
    },
    leaveReview: () => preview?.close(),
    async close(summary) {
      await form.close();
      ui.notifications.info(actions.message(summary));
    },
    retry: actions.retry,
    refresh: actions.refresh,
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
    type: REMINDER_EVENT,
    ...clock,
    userId: game.user.id,
  });

  return {
    ...windowContext(invoice, invoice.status === "denied", true),
    transactionReview: true,
    reminderReview: true,
    reminders: [reminder],
  };
}

function previewReminder(invoice, options, form, deliver, opener, capture) {
  const display = reminderPreview(invoice, options, capture);

  if (!display) return feedback(form, REMINDER_ERROR.INVALID);

  const buttons = reminderActions("back", "BackToEdit", (event, button, app) =>
    deliver(options, form, app),
  );

  return reminderReviewPage(form, opener, buttons, { invoice, display });
}

export function openReminderForm(invoice, actions, updated) {
  const deliver = (draft, form, preview) =>
    actions.submitReminder(
      draft,
      reminderView(form, preview, {
        message: () => translate("ReminderSent"),
        refresh: updated,
      }),
    );
  const options = reminderOptions();
  const buttons = reminderActions("cancel", "Cancel", (event, button, app) =>
    deliver(options(button.form), app),
  );

  if (!invoice.sharedReminder)
    buttons.splice(1, 0, {
      action: "review",
      type: "button",
      label: translate("Review"),
      callback: (event, button, app) =>
        previewReminder(
          invoice,
          options(button.form),
          app,
          deliver,
          button,
          actions.captureGameTime,
        ),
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
      render: (event, app) => {
        if (!invoice.sharedReminder) rememberReminderOrigin(app, opener);
        bindReminderMessage(
          app.element,
          invoice.status,
          [invoice],
          invoice.sharedReminder?.suggestion,
        );
      },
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
