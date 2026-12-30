import { reminderEvents } from "../../domains/notifications/reminder-core.js";
import { displayStatusEvent } from "../individual/status-history.js";
import { renderDialogContent } from "../templates/dom.js";

export async function showNotices(application, invoice) {
  const slot = application?.element?.querySelector("[data-invoice-reminders]");

  if (!slot || !invoice) return false;

  const events = reminderEvents(invoice);

  if (!events.length) return false;

  const current = () => slot.querySelectorAll("[data-reminder-id]").length >= events.length;

  if (current()) return true;

  const content = await renderDialogContent("reminder", {
    collapsible: true,
    reminders: events.reverse().map(displayStatusEvent),
  });

  // A breadcrumb can temporarily detach a live invoice while its draft stays open.
  if (!application.rendered || !application.element.contains(slot)) return false;
  if (current()) return true;

  const focused = slot.contains(document.activeElement);

  if (slot.querySelector("details:not([open])")) content.querySelector("details").open = false;
  slot.replaceChildren(...content.children);
  if (focused) slot.querySelector("summary")?.focus({ preventScroll: true });
  application.setPosition({ height: "auto" });

  return true;
}
