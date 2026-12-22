import { reminderInvoice, reminderTargets, sharedStage } from "../invoices/shared-pending-core.js";
import { translate } from "./dialogs.js";
import { displayStatusEvent, openReminderForm } from "./status-history.js";

export function sharedNotices(record) {
  return (record.notices ?? []).map((notice) => {
    if (!Number.isFinite(notice.timestamp))
      return { user: translate("SharedHistory.GM"), description: notice.message };
    const event = displayStatusEvent({
      ...notice,
      type: "reminder",
      description: notice.message,
    });
    if (!notice.userId) event.user = translate("SharedHistory.GM");
    return event;
  });
}

export function openSharedReminder(record, actions, returnFocus) {
  const targets = reminderTargets(record);
  if (!game.user.isGM || !targets.length) return;
  const { snapshot } = record;
  const title = snapshot.title || snapshot.catalog?.service?.name || translate("Shared.Title");
  const names = targets.map(({ recipientId }) => game.users.get(recipientId)?.name).join(", ");
  const sharedReminder = {
    title,
    audience: translate("Shared.Remind", { names }),
    stage: translate("Shared." + sharedStage(record)),
    suggestion: translate("Shared.Suggestion", { title }),
  };
  const invoice = { ...reminderInvoice(record), sharedReminder };
  const sendReminder = async (quoteId, draft) => {
    if (quoteId !== record.id || !draft.description?.trim()) return { error: "InvalidReminder" };
    const saved = await actions.submit(record, "remind", draft);
    return saved ? { invoice } : { error: "Shared.Stale" };
  };
  return openReminderForm(invoice, {
    captureGameTime: actions.captureGameTime,
    sendReminder,
    returnFocus,
  });
}

export function sharedControl(state, record, button) {
  if (!game.user.isGM && !button.hasAttribute("data-open-shared")) return;
  const actions = state.actions.shared;
  const restore = () => {
    if (state.current !== record.id) return;
    const selector = button.hasAttribute("data-open-shared")
      ? "[data-open-shared]"
      : "[data-invoice-remind]";
    (state.results.querySelector(selector) ?? state.results.querySelector("h2"))?.focus();
  };
  if (button.hasAttribute("data-open-shared")) return actions.openById(record.id, restore);
  if (button.hasAttribute("data-invoice-remind"))
    return openSharedReminder(record, actions, restore);
  if (button.hasAttribute("data-copy-transaction")) return actions.copy(record);
}
