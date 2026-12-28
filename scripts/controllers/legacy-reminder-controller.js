import { statusEvents } from "../domains/transactions/invoices/status-history-core.js";
import { reminderEvents } from "../domains/notifications/reminder-core.js";

export function legacyReminderController({ current, checkpoint: forInvoice }, reopen) {
  const latest = new Map();
  const active = new Set();

  async function show(invoice) {
    if (!current(invoice.snapshot.recipientId)) return;

    const events = statusEvents(invoice);

    if (events.length < statusEvents(latest.get(invoice.id) ?? {}).length) return;
    latest.set(invoice.id, invoice);
    if (active.has(invoice.id)) return;

    const reminders = reminderEvents(invoice);

    // Pending invoices with delivery receipts use the same alert policy as new invoices.
    if (!reminders.length || reminders.at(-1).alertToken) return;

    const checkpoint = forInvoice(invoice.id);
    const unseen = reminders.slice(
      reminders.findIndex((event) => event.reminderId === checkpoint.read()) + 1,
    );

    if (!unseen.length) return;
    active.add(invoice.id);
    try {
      const shown = await reopen(invoice.id, unseen);

      if (shown && current(invoice.snapshot.recipientId)) checkpoint.save(unseen.at(-1).reminderId);
    } finally {
      active.delete(invoice.id);
    }
    if (latest.get(invoice.id) !== invoice) await show(latest.get(invoice.id));
  }

  return show;
}
