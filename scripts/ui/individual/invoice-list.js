import { observe } from "../../infrastructure/foundry/client-messages.js";
import { visitPane } from "../workspace/pane-history.js";

export const LIST_RETURNED = "invoicesListReturned";

const active = new WeakMap();
const lists = new WeakMap();

export function bindInvoiceList(panel, list) {
  lists.set(panel, list);
}

export function showInvoiceList(panel) {
  if (!panel) return;

  const entry = active.get(panel);

  if (!entry) return lists.get(panel)?.();

  const { view, offset, origin } = entry;

  active.delete(panel);

  const invoiceId = view.element.dataset.issuedId;

  view.element.remove();

  const content = panel.querySelector("[data-manager-content]");

  content.hidden = false;
  visitPane(panel, null, showInvoiceList);
  if (!panel.isConnected) return;
  if (content.querySelector(".invoices-history-record")) return lists.get(panel)?.();
  panel.scrollTop = offset;
  if (!panel.hidden) {
    const card = Array.from(content.querySelectorAll("[data-history-open]")).find(
      (button) => button.dataset.historyOpen === invoiceId,
    );
    const target = origin?.isConnected && !origin.hidden ? origin : card;

    (target ?? panel).focus({ preventScroll: true });
  }
  content.dispatchEvent(new Event(LIST_RETURNED));
}

export function displayInvoiceDetail(panel, view) {
  // Keep the list mounted and retain the detached response draft until the Ledger closes.
  const previous = active.get(panel);

  if (previous?.view === view) return;

  const content = panel.querySelector("[data-manager-content]");
  const offset = previous?.offset ?? panel.scrollTop;
  const origin = view.element.parentElement;

  if (origin && origin !== panel) observe(showInvoiceList(origin));
  if (previous) previous.view.element.remove();
  else visitPane(panel, null, showInvoiceList);

  const focus = panel.ownerDocument.activeElement;
  const selected = focus?.closest(".invoices-history-record-card");
  const selectedId = selected?.querySelector("[data-history-open]")?.dataset.historyOpen;
  const control =
    content.contains(focus) && selectedId === view.element.dataset.issuedId ? focus : null;

  content.hidden = true;
  active.set(panel, { view, offset, origin: control });
  panel.append(view.element);
  panel.scrollTop = 0;
  visitPane(
    panel,
    view.element.dataset.issuedId,
    (target) => view.bringToFront(target),
    () => view.rendered,
  );
}
