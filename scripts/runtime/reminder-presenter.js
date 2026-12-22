import { MODULE_ID } from "../core/identity.js";
import { statusEvents } from "../invoices/status-history-core.js";
function browserCheckpoint(invoiceId) {
  const key = `${MODULE_ID}:reminders:${game.world.id}:${game.user.id}:${invoiceId}`;
  return {
    read: () => localStorage.getItem(key),
    save: (reminderId) => localStorage.setItem(key, reminderId),
  };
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
    // Pending invoices with delivery receipts use the same alert policy as new invoices.
    if (!reminders.length || reminders.at(-1).alertToken) return;
    const checkpoint = browserCheckpoint(invoice.id);
    const unseen = reminders.slice(
      reminders.findIndex((event) => event.reminderId === checkpoint.read()) + 1,
    );
    if (!unseen.length) return;
    active.add(invoice.id);
    try {
      const shown = await reopen(invoice.id, unseen);
      if (shown) checkpoint.save(unseen.at(-1).reminderId);
    } finally {
      active.delete(invoice.id);
    }
    if (latest.get(invoice.id) !== invoice) await show(latest.get(invoice.id));
  }
  return show;
}
