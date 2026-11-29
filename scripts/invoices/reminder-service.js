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
  if (
    invoice &&
    statusEvents(invoice).some(
      (event) => event.reminderId === options.reminderId && event.type === "reminder",
    )
  )
    return { invoice };
  if (!canRemind(invoice)) return { error: "ReminderUnavailable" };
  const details = reminderDetails(invoice, options);
  if (!details) return { error: "InvalidReminder" };
  const next = appendStatusEvent(invoice, "reminder", {
    timestamp: Date.now(),
    userId: repository.currentUserId(),
    gameTime: repository.captureGameTime?.(),
    ...details,
  });
  if (!(await repository.outcome(document, next))) return { error: "ReminderUnavailable" };
  return { invoice: next };
}
