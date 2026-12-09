import { MODULE_ID } from "../core/identity.js";
import { statusEvents } from "../invoices/status-history-core.js";
import { descriptionExcerpt } from "../ui/descriptions.js";
import { dialog, observe, translate } from "../ui/dialogs.js";
import { displayStatusEvent } from "../ui/status-history.js";
import { canRespond } from "./invoice-presenter.js";

function browserCheckpoint(invoiceId) {
  const key = `${MODULE_ID}:reminders:${game.world.id}:${game.user.id}:${invoiceId}`;
  return {
    read: () => localStorage.getItem(key),
    save: (reminderId) => localStorage.setItem(key, reminderId),
  };
}

function reminderButtons(reviewable, review) {
  const close = (event, button, application) => application.close();
  const buttons = [{ action: "close", label: translate("Close"), default: true, callback: close }];
  if (reviewable)
    buttons.unshift({
      action: "review",
      label: translate("Review"),
      async callback(event, button, application) {
        await application.close();
        await review();
      },
    });
  return buttons;
}

function openReminders(invoice, reminders, reopen, close) {
  const responsive = canRespond(invoice);
  return dialog(
    "reminder",
    translate("IncomingReminder"),
    {
      ...invoice.snapshot,
      description: descriptionExcerpt(
        invoice.snapshot.description,
        invoice.snapshot.descriptionFormat,
      ),
      reminders: reminders.map(displayStatusEvent),
      denied: invoice.status === "denied",
      responsive,
    },
    reminderButtons(responsive || invoice.status === "denied", () => reopen(invoice.id)),
    {
      classes: ["invoices-dialog", "invoices-editor-dialog"],
      form: { closeOnSubmit: false },
      close,
      id: `${MODULE_ID}-reminder-${invoice.id}`,
    },
  );
}

export function reminderPresenter(reopen) {
  const latest = new Map();
  const active = new Set();

  async function show(invoice) {
    if (invoice.snapshot.recipientId !== game.user.id) return;
    const events = statusEvents(invoice);
    if (events.length < statusEvents(latest.get(invoice.id) ?? {}).length) return;
    latest.set(invoice.id, invoice);
    if (active.has(invoice.id)) return;
    const reminders = events.filter((event) => event.type === "reminder");
    if (!reminders.length) return;
    const checkpoint = browserCheckpoint(invoice.id);
    const unseen = reminders.slice(
      reminders.findIndex((event) => event.reminderId === checkpoint.read()) + 1,
    );
    if (!unseen.length) return;
    active.add(invoice.id);
    try {
      await openReminders(invoice, unseen, reopen, () => {
        active.delete(invoice.id);
        observe(show(latest.get(invoice.id)));
      });
      checkpoint.save(unseen.at(-1).reminderId);
    } catch (error) {
      active.delete(invoice.id);
      throw error;
    }
  }
  return show;
}
