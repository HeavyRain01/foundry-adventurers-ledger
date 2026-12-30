import { bindCardBreadcrumb } from "../workspace/card-navigation.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { displayInvoiceDetail, showInvoiceList } from "./invoice-list.js";
import { renderDialogContent } from "../templates/dom.js";
import { previewWorkspacePage } from "../workspace/workspace-layout.js";

let openLedger;
const views = new Set();

export function connectInvoicePanes(manager) {
  openLedger = manager;
}

export function releaseInvoicePanes() {
  for (const view of views) view.close();
}

async function present(view, source) {
  const ledger = await openLedger();

  if (!ledger?.element || !view.rendered) return false;

  const { element } = view;
  const page = game.user.isGM ? "invoice" : "pending";
  const selector = `[data-manager-panel="${page}"]:not([hidden])`;
  const current = source?.closest?.(selector) ?? element.closest(selector);
  const panel = current || (await previewWorkspacePage(ledger.element, page));

  if (!panel?.isConnected || !view.rendered) return false;
  displayInvoiceDetail(panel, view);

  const title = element.querySelector("h2");

  if (title) {
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }

  return true;
}

function dispose(view, close) {
  if (!views.delete(view)) return;

  const panel = view.element.parentElement;

  if (panel) observe(showInvoiceList(panel));
  view.dispatchEvent(new Event("close"));
  close?.();
}

function createView(element, close) {
  const view = Object.assign(new EventTarget(), {
    element,
    setPosition() {},
    bringToFront: (source) => present(view, source),
    close: () => dispose(view, close),
  });

  Object.defineProperty(view, "rendered", { get: () => views.has(view) });
  views.add(view);
  bindCardBreadcrumb(element, { list: () => showInvoiceList(element.parentElement) });

  const done = element.querySelector("[data-invoice-done]");

  if (done) done.onclick = () => view.close();

  return view;
}

export async function invoicePane(name, context, { id: paneId, classes, render, close, source }) {
  const breadcrumb = {
    collection: translate(game.user.isGM ? "InvoiceTab" : "PendingNavigation"),
    current: context.invoiceTitle || context.title,
  };
  const element = await renderDialogContent(name, { ...context, pane: true, breadcrumb });

  element.id = paneId;
  element.dataset.issuedId = context.id;
  element.classList.add("invoices-invoice-pane", ...classes);

  const view = createView(element, close);

  try {
    if (!(await present(view, source))) {
      view.close();

      return;
    }
    render?.(null, view);

    return view;
  } catch (error) {
    view.close();
    throw error;
  }
}
