import { translate } from "./dialogs.js";
import { renderDialogContent } from "./templates/dom.js";
import { navigateWorkspace } from "./workspace-layout.js";

export async function showDeliveryReceipt(manager, origin, receipt) {
  if (!manager?.isConnected) return;
  const { scheduled, updated, count, name } = receipt;
  const title = translate(updated ? "ScheduleUpdated" : scheduled ? "ScheduleSaved" : "Sent");
  const message = translate(count === 1 ? "DeliveryRecipient" : "DeliveryRecipientCount", {
    name,
    count,
  });
  const link = translate(scheduled ? "GoToSchedules" : "History");
  const body = await renderDialogContent("delivery-receipt", { title, message, link });
  const panel = body.firstElementChild;
  manager.querySelector("[data-delivery-receipt] [data-delivery-close]")?.click();
  manager.append(panel);
  const dismiss = () => {
    manager.removeEventListener("click", outside, true);
    panel.remove();
  };
  const outside = (event) => {
    if (!panel.contains(event.target)) dismiss();
  };
  manager.addEventListener("click", outside, true);
  panel.querySelector("[data-delivery-close]").onclick = dismiss;
  panel.querySelector("[data-delivery-open]").onclick = () => {
    navigateWorkspace(manager, scheduled ? "series" : "history", undefined, undefined, origin);
    dismiss();
  };
}
