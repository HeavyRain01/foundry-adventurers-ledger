import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../templates/dom.js";
import { portrait } from "../history/history-delivery.js";

function recipient({ actorId, actorName, recipientId, recipientName, id: invoiceId }) {
  const name = actorName || game.actors.get(actorId)?.name || "?";
  const user = recipientName || game.users.get(recipientId)?.name;

  return { id: invoiceId, name, user, ...portrait({ actorId, actorName: name }) };
}

export async function showDeliveryReceipt(manager, origin, receipt) {
  const { seriesId, updated, recipients, links } = receipt;
  const title =
    receipt.title ?? translate(updated ? "ScheduleUpdated" : seriesId ? "ScheduleSaved" : "Sent");
  const count = recipients.length;
  const body = await renderDialogContent("delivery-receipt", {
    title,
    seriesId,
    rows: recipients.map(recipient),
    count: receipt.summary ?? (count > 1 && translate("DeliveryRecipientCount", { count })),
  });

  if (!manager?.isConnected) return;
  manager.querySelector("[data-delivery-receipt]")?.close();
  presentReceipt(manager, origin, body.firstElementChild, seriesId, links);
}

function presentReceipt(manager, origin, panel, seriesId, links) {
  manager.querySelector(".invoices-stage").append(panel);
  panel.onclose = () => {
    panel.remove();
    if (document.activeElement !== document.body || !origin) return;

    const pane = manager.querySelector(`[data-pane-key="${CSS.escape(origin)}"]`);

    pane?.querySelector('[name=title],[data-schedule-action="edit"]')?.focus();
  };
  panel.onclick = (event) => {
    if (event.target === panel || event.target.closest("[data-delivery-close]")) panel.close();

    const button = event.target.closest("[data-delivery-open]");

    if (!button) return;
    panel.close();

    const open = seriesId ? links.schedule : links.transaction;

    observe(open(button.dataset.deliveryOpen, origin));
  };
  panel.showModal();
}
