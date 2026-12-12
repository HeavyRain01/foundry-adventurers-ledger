import { reminderDetails } from "../invoices/status-history-core.js";
import { historyEntries } from "../invoices/history-entries-core.js";
import { massRecipients } from "../invoices/mass-reminder-core.js";
import { sendMassReminders } from "../invoices/reminder-service.js";
import { dialog, translate } from "./dialogs.js";
import { reminderFormContext } from "./reminder-dates.js";
import { bindReminderMessage } from "./reminder-message.js";
import { feedback, reminderOptions, reminderPreview } from "./status-history.js";
import { bindRecipientPreview, reviewIdentity } from "./transaction-review.js";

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
    return display ? { invoice, display } : { error: "InvalidReminder" };
  };
  return dialog(
    "transaction-review",
    translate("Review"),
    reviewContext(batch),
    [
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
    ],
    {
      ...reviewIdentity(),
      form: { closeOnSubmit: false },
      render: (event, app) => bindRecipientPreview(app, resolve),
      close: () => opener.focus(),
    },
  );
}

function retryState(batch, form, failed, summary) {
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
  if (batch.sent) {
    for (const control of root.querySelectorAll(
      "[data-reminder-time], [data-description-edit], [data-restore-suggestion]",
    ))
      control.disabled = true;
  }
  error.scrollIntoView({ block: "nearest" });
}

async function deliver(batch, draft, form, preview) {
  if (batch.busy) return;
  batch.busy = true;
  const root = (preview ?? form).element;
  root.inert = true;
  try {
    const { sent, failed, skipped } = await sendMassReminders(
      batch.targets,
      draft,
      batch.actions.sendReminder,
    );
    batch.sent += sent.length;
    batch.skipped += skipped;
    const summary = translate("MassReminderResult", {
      sent: batch.sent,
      skipped: batch.skipped,
      failed: failed.length,
    });
    await preview?.close();
    if (failed.length) retryState(batch, form, failed, summary);
    else {
      await form.close();
      ui.notifications.info(summary);
    }
    await batch.refresh();
  } finally {
    root.inert = false;
    batch.busy = false;
  }
}

function buttons(batch) {
  const options = reminderOptions();
  const submit = (event, button, form) => {
    const draft = options(button.form);
    const clock = { timestamp: Date.now(), gameTime: batch.actions.captureGameTime() };
    if (batch.targets.some((invoice) => !reminderDetails(invoice, draft, clock)))
      return feedback(form, "InvalidReminder");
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

export function openMassReminder(state, render) {
  if (!game.user.isGM) return;
  const { current, actions } = state;
  const entries = historyEntries(state.invoices, {}, state.records, game.user.isGM);
  const targets = massRecipients(entries.find((entry) => entry.id === current));
  if (!targets.length) return ui.notifications.warn(translate("ReminderUnavailable"));
  const opener = document.activeElement;
  const refresh = async () => {
    state.invoices = await actions.list();
    if (state.current === current) await render(state, current, "live");
  };
  const batch = { targets, actions, refresh, sent: 0, skipped: 0 };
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
    render: (event, app) => bindReminderMessage(app.element, status, targets),
  });
}
