import { reminderDetails } from "../../domains/notifications/reminder-core.js";
import { massRecipients } from "../../domains/notifications/mass-reminder-core.js";
import { REMINDER_ERROR } from "../../domains/notifications/notification-options-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { dialog } from "../blocks/dialog/dialogs.js";
import { reminderFormContext } from "./reminder-dates.js";
import { bindReminderMessage } from "./reminder-message.js";
import { feedback, reminderOptions, reminderPreview, reminderView } from "./reminder-form.js";
import { rememberReminderOrigin, reminderReviewPage } from "./reminder-review.js";

function recipientName({ snapshot }) {
  return translate("MassReminderPair", { actor: snapshot.actorName, user: snapshot.recipientName });
}

function countLabel(count) {
  return translate(count === 1 ? "OneReviewRecipient" : "ReviewRecipients", { count });
}

function sendLabel(batch) {
  return batch.retry
    ? translate("MassReminderRetry")
    : translate("SendToMany", { count: batch.targets.length });
}

function reviewContext(batch) {
  const actors = batch.targets.map(({ snapshot }) => ({
    ...snapshot,
    image: game.actors.get(snapshot.actorId)?.img ?? "icons/svg/mystery-man.svg",
  }));
  const recipientCount = countLabel(actors.length);

  return { actors, recipientCount };
}

function review(batch, draft, form, opener) {
  const resolve = (index) => {
    const invoice = batch.targets[index];
    const display = reminderPreview(invoice, draft, batch.actions.captureGameTime);

    return display ? { invoice, display } : { error: REMINDER_ERROR.INVALID };
  };
  const buttons = [
    {
      action: "back",
      label: translate("BackToEdit"),
      callback: (event, button, app) => app.close(),
    },
    {
      action: "issue",
      label: sendLabel(batch),
      callback: (event, button, app) => deliver(batch, draft, form, app),
    },
  ];

  return reminderReviewPage(form, opener, buttons, { ...reviewContext(batch), resolve });
}

function retryState(batch, form, { sent, failed }, summary) {
  batch.targets = failed.map((row) => row.invoice);
  batch.retry = true;

  const root = form.element;

  root.querySelector("[data-mass-count]").textContent = countLabel(failed.length);
  root.querySelector("[data-mass-names]").textContent = batch.targets
    .map(recipientName)
    .join(" / ");
  root.querySelector('[data-action="send"]').textContent = sendLabel(batch);

  const error = root.querySelector("[data-reminder-error]");

  error.hidden = false;
  error.textContent = summary + " " + translate(failed[0].error);
  if (sent) {
    for (const control of root.querySelectorAll(
      "[data-reminder-time], [data-description-edit], [data-restore-suggestion]",
    ))
      control.disabled = true;
  }
  error.scrollIntoView({ block: "nearest" });
}

function deliver(batch, draft, form, preview) {
  const message = ({ sent, skipped, failed }) =>
    translate("MassReminderResult", { sent, skipped, failed: failed.length });

  return batch.submit(
    draft,
    reminderView(form, preview, {
      message,
      retry: (summary) => retryState(batch, form, summary, message(summary)),
      refresh: batch.refresh,
    }),
  );
}

function buttons(batch) {
  const options = reminderOptions();
  const submit = (event, button, form) => {
    const draft = options(button.form);
    const clock = { timestamp: Date.now(), gameTime: batch.actions.captureGameTime() };

    if (batch.targets.some((invoice) => !reminderDetails(invoice, draft, clock)))
      return feedback(form, REMINDER_ERROR.INVALID);

    return button.dataset.action === "review"
      ? review(batch, draft, form, button)
      : deliver(batch, draft, form);
  };

  return [
    {
      action: "cancel",
      label: translate("Cancel"),
      default: true,
      callback: (event, button, app) => app.close(),
    },
    { action: "review", type: "button", label: translate("Review"), callback: submit },
    { action: "send", label: sendLabel(batch), callback: submit },
  ];
}

export function openMassReminder(state) {
  if (!game.user.isGM) return;

  const { current, actions } = state;
  const targets = massRecipients(state.query.entry(current));

  if (!targets.length) return ui.notifications.warn(translate(REMINDER_ERROR.UNAVAILABLE));

  const opener = document.activeElement;
  const refresh = async () => {
    if (state.requested === current && state.query.current()) await state.refresh();
  };
  const batch = { targets, actions, refresh, submit: actions.reminders.mass(targets) };
  const context = {
    ...reminderFormContext(targets[0], actions.captureGameTime, targets),
    massCount: countLabel(targets.length),
    massNames: targets.map(recipientName).join(" / "),
    sample: recipientName(targets[0]),
  };
  const status = targets.every((row) => row.status === "partial") ? "partial" : "pending";

  return dialog("reminder-form", translate("SendReminder"), context, buttons(batch), {
    form: { closeOnSubmit: false },
    classes: ["invoices-dialog", "invoices-editor-dialog", "invoices-reminder-actions"],
    close: () =>
      (opener?.isConnected ? opener : state.results.querySelector("[data-mass-remind]"))?.focus(),
    render: (event, app) => {
      rememberReminderOrigin(app, state.target);
      bindReminderMessage(app.element, status, targets);
    },
  });
}
