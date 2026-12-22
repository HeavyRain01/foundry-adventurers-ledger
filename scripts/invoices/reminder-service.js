import { outstanding } from "./mass-reminder-core.js";
import {
  appendStatusEvent,
  canRemind,
  reminderDetails,
  statusEvents,
} from "./status-history-core.js";

export function reminderSender(repository, runExclusive) {
  return (invoiceId, options) =>
    runExclusive(async () => {
      if (!repository.isAuthority()) return { error: "ReminderRequiresActiveGM" };
      const current = await repository.read(repository.document(invoiceId));
      if (!current) return { error: "ReminderUnavailable" };
      let sendOutcome = { error: "ReminderRequiresActiveGM" };
      await repository.withActorLock(current.snapshot.actorId, async () => {
        sendOutcome = await sendLocked(repository, invoiceId, options);
      });
      return sendOutcome;
    });
}

async function sendLocked(repository, invoiceId, options) {
  const document = await repository.freshDocument(invoiceId);
  const invoice = await repository.read(document);
  if (!repository.isAuthority()) return { error: "ReminderRequiresActiveGM" };
  const sent =
    invoice &&
    statusEvents(invoice).some(
      (event) => event.reminderId === options.reminderId && event.type === "reminder",
    );
  if (sent) return { invoice };
  if (options.mass && !outstanding(invoice)) return { error: "ReminderUnavailable" };
  if (!canRemind(invoice)) return { error: "ReminderUnavailable" };
  const clock = {
    timestamp: Math.max(Date.now(), statusEvents(invoice).at(-1)?.timestamp ?? 0),
    gameTime: repository.captureGameTime?.(),
  };
  const details = reminderDetails(invoice, options, clock);
  if (!details) return { error: "InvalidReminder" };
  const alertToken =
    ["pending", "partial"].includes(invoice.status) && repository.reminderToken?.();
  const next = appendStatusEvent(invoice, "reminder", {
    ...(alertToken && { alertToken }),
    ...clock,
    userId: repository.currentUserId(),
    ...details,
  });
  if (!(await repository.outcome(document, next, { ledgerReminder: !!alertToken })))
    return { error: "ReminderRetry" };
  return { invoice: next };
}

export async function sendMassReminders(invoices, options, send) {
  const failed = [];
  const sent = [];
  let skipped = 0;
  for (const invoice of invoices) {
    try {
      const outcome = await send(invoice.id, { ...options, mass: true });
      if (outcome.error === "ReminderUnavailable") skipped++;
      else if (outcome.error) failed.push({ invoice, error: outcome.error });
      else sent.push(outcome.invoice);
    } catch {
      failed.push({ invoice, error: "ReminderRetry" });
    }
  }
  return { sent, failed, skipped };
}
