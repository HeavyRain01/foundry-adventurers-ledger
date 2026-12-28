import { statusEvents } from "../transactions/invoices/status-history-core.js";
import { canRemind, outstanding, reminderDetails } from "./reminder-core.js";
import { REMINDER_ERROR, SHARED_REMINDER } from "./notification-options-core.js";

/** Resolve the draft only against the locked invoice. The transaction
 * recorder owns the write. now() returns real milliseconds, captureGameTime()
 * supplies an optional saved clock and reminderToken() supplies an opaque ID.
 */
export function reminderSender(record, { now, captureGameTime, reminderToken }) {
  return (invoiceId, options) =>
    record(invoiceId, options.reminderId, (invoice) => {
      if ((options.mass && !outstanding(invoice)) || !canRemind(invoice))
        return { error: REMINDER_ERROR.UNAVAILABLE };

      const clock = {
        timestamp: Math.max(now(), statusEvents(invoice).at(-1)?.timestamp ?? 0),
        gameTime: captureGameTime?.(),
      };
      const details = reminderDetails(invoice, options, clock);

      if (!details) return { error: REMINDER_ERROR.INVALID };

      const alertToken = outstanding(invoice) && reminderToken?.();

      return { ...(alertToken && { alertToken }), ...clock, ...details };
    });
}

/** Shared transactions recheck revision, ownership and targets under their own lock. */
export async function sendSharedReminder(record, draft, submit) {
  if (!draft.description?.trim()) return { error: REMINDER_ERROR.INVALID };

  const saved = await submit(record, SHARED_REMINDER, draft);

  return saved ? { invoice: record } : { error: REMINDER_ERROR.STALE };
}

export async function sendMassReminders(invoices, options, send, current = () => true) {
  const failed = [];
  const sent = [];
  let skipped = 0;

  for (const invoice of invoices) {
    try {
      if (!current()) return { error: REMINDER_ERROR.AUTHORITY };

      const outcome = await send(invoice.id, { ...options, mass: true });

      if (outcome.error === REMINDER_ERROR.UNAVAILABLE) skipped++;
      else if (outcome.error) failed.push({ invoice, error: outcome.error });
      else sent.push(outcome.invoice);
    } catch {
      failed.push({ invoice, error: REMINDER_ERROR.RETRY });
    }
  }

  return { sent, failed, skipped };
}
