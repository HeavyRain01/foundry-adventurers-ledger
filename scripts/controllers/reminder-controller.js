import { REMINDER_ERROR } from "../domains/notifications/notification-options-core.js";

function updateBatch(batch, outcome) {
  batch.sent += outcome.sent.length;
  batch.skipped += outcome.skipped;
  batch.targets = outcome.failed.map((row) => row.invoice);

  return { sent: batch.sent, skipped: batch.skipped, failed: outcome.failed };
}

/** One submit sequence per dialog, shared with its review page.
 * A mass retry retains the same draft ID and only unfinished recipients.
 */
export function createReminderController(current, send, targets) {
  let busy = false;
  const batch = { targets, sent: 0, skipped: 0 };

  return async (draft, view) => {
    if (busy || !current() || !view.active()) return;
    busy = true;
    view.busy(true);
    try {
      const outcome = await send(draft, batch.targets);

      if (!current() || !view.active()) return;
      if (outcome.error) return view.feedback(outcome.error);

      const summary = targets ? updateBatch(batch, outcome) : outcome;

      await view.leaveReview();
      if (!current() || !view.open()) return;
      if (summary.failed?.length) view.retry(summary);
      else await view.close(summary);
      if (current()) await view.refresh?.(summary.invoice);
    } catch (error) {
      if (current() && view.active()) view.feedback(REMINDER_ERROR.RETRY, error);
    } finally {
      busy = false;
      view.busy(false);
    }
  };
}
