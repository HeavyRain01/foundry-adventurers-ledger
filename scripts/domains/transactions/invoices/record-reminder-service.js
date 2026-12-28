import { appendStatusEvent, statusEvents } from "../../../invoices/status-history-core.js";
import {
  DELIVERY_OPTION,
  REMINDER_ERROR,
  REMINDER_EVENT,
} from "../../notifications/notification-options-core.js";

/** Record one reminder on the issuing GM's response queue. Re-read under
 * the Actor lock. An acknowledged retry returns the saved invoice as is.
 * prepare receives the current invoice and returns event fields or an error.
 */
export function createReminderRecorder(repository, runExclusive) {
  return (invoiceId, reminderId, prepare) => {
    const userId = repository.currentUserId();
    const authorized = () =>
      userId && repository.currentUserId() === userId && repository.isAuthority();

    return runExclusive(async () => {
      if (!authorized()) return { error: REMINDER_ERROR.AUTHORITY };

      const current = await repository.read(repository.document(invoiceId));

      if (!authorized()) return { error: REMINDER_ERROR.AUTHORITY };
      if (!current) return { error: REMINDER_ERROR.UNAVAILABLE };

      let outcome = { error: REMINDER_ERROR.AUTHORITY };

      await repository.withActorLock(current.snapshot.actorId, async () => {
        outcome = await recordLocked(repository, current, {
          userId,
          authorized,
          reminderId,
          prepare,
        });
      });

      return outcome;
    });
  };
}

async function recordLocked(repository, current, { userId, authorized, reminderId, prepare }) {
  const document = await repository.freshDocument(current.id);
  const invoice = await repository.read(document);

  if (!authorized()) return { error: REMINDER_ERROR.AUTHORITY };
  if (
    !invoice ||
    invoice.snapshot.actorId !== current.snapshot.actorId ||
    invoice.snapshot.recipientId !== current.snapshot.recipientId
  )
    return { error: REMINDER_ERROR.UNAVAILABLE };

  const sent = statusEvents(invoice).some(
    (event) => event.reminderId === reminderId && event.type === REMINDER_EVENT,
  );

  if (sent) return { invoice };

  const fields = prepare(invoice);

  if (fields.error) return fields;

  const next = appendStatusEvent(invoice, REMINDER_EVENT, { ...fields, userId });
  const options = { [DELIVERY_OPTION.REMINDER]: !!fields.alertToken };

  if (!(await repository.outcome(document, next, options))) return { error: REMINDER_ERROR.RETRY };

  return { invoice: next };
}
