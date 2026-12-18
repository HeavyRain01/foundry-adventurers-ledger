import { ownsActor, submitResponse } from "../invoices/foundry-invoices.js";
import { acceptsResponse, responseRetryKey } from "../invoices/invoice-core.js";
import { hasStatusEvent } from "../invoices/status-history-core.js";
import { reportError, translate } from "../ui/dialogs.js";
import { renderDialogContent } from "../ui/templates/dom.js";
import { displayStatusEvent } from "../ui/status-history.js";
import { revealGrant } from "../ui/reward-reveal.js";
import { openInvoice, windowContext } from "../ui/invoice-windows.js";

export function canRespond(invoice) {
  return (
    acceptsResponse(invoice) &&
    invoice.snapshot.recipientId === game.user.id &&
    ownsActor(game.actors.get(invoice.snapshot.actorId), game.user)
  );
}

function responseSender(getInvoice) {
  return async (displayedInvoice, decision, amounts, comment) => {
    const invoice = await getInvoice(displayedInvoice.id);
    if (!canRespond(invoice) || responseRetryKey(invoice) !== responseRetryKey(displayedInvoice)) {
      ui.notifications.warn(translate("CannotRespond"));
      return false;
    }
    const message = await submitResponse(
      invoice.id,
      decision,
      translate("Response"),
      responseRetryKey(invoice),
      amounts,
      comment,
    );
    if (!message) {
      ui.notifications.warn(translate("CannotRespond"));
      return false;
    }
    ui.notifications.info(translate("Response"));
    return true;
  };
}

function viewRecorder() {
  const viewed = new Set();
  return async (invoice) => {
    if (viewed.has(invoice.id) || hasStatusEvent(invoice, "viewed")) return;
    viewed.add(invoice.id);
    try {
      if (await submitResponse(invoice.id, "view", translate("ViewReceipt"))) return;
    } catch (error) {
      reportError(error);
    }
    viewed.delete(invoice.id);
  };
}

function presentWithReceipt(invoice, sendResponse, recordView, close, automatic) {
  let receipt;
  const respond = async (...args) => {
    await receipt;
    return sendResponse(...args);
  };
  return openInvoice(
    invoice,
    respond,
    close,
    () => {
      receipt = recordView(invoice);
    },
    { arriving: automatic && !hasStatusEvent(invoice, "viewed") },
  );
}

async function readOnlyRecord(invoice, windows) {
  const record = await openInvoice(invoice, null, () => windows.delete(invoice.id), null, {
    readOnly: true,
  });
  windows.set(invoice.id, { application: record, readOnly: true, status: invoice.status });
  return record;
}

function receiptPresenter(getInvoice) {
  const sendResponse = responseSender(getInvoice);
  const recordView = viewRecorder();
  return (invoice, close, automatic) =>
    presentWithReceipt(invoice, sendResponse, recordView, close, automatic);
}

async function foreground(invoiceId, windows, getInvoice) {
  const opened = windows.get(invoiceId);
  if (!opened) return;
  const latest = await getInvoice(invoiceId);
  if (windows.get(invoiceId) !== opened) return;
  if (
    latest?.snapshot.recipientId !== game.user.id ||
    Boolean(opened.readOnly) !== !canRespond(latest) ||
    (opened.readOnly
      ? latest.status !== opened.status
      : responseRetryKey(latest) !== opened.retryKey)
  )
    return opened.application.close();
  await opened.application.maximize();
  opened.application.bringToFront();
}

async function showNotices(application, events) {
  if (!application || !events?.length) return false;
  const content = await renderDialogContent("reminder", {
    reminders: events.map(displayStatusEvent),
  });
  const slot = application.element?.querySelector("[data-invoice-reminders]");
  if (!slot?.isConnected) return false;
  slot.append(...content.children);
  application.setPosition({ height: "auto" });
  slot.scrollIntoView({ block: "nearest" });
  return true;
}

function windowOpener(getInvoice, windows, dismissed) {
  const present = receiptPresenter(getInvoice);
  return async (invoiceId, automatic = false, notices) => {
    if (windows.has(invoiceId)) {
      if (!automatic) await foreground(invoiceId, windows, getInvoice);
      if (windows.has(invoiceId)) return showNotices(windows.get(invoiceId)?.application, notices);
    }
    if (automatic && dismissed.has(invoiceId)) return;
    windows.set(invoiceId, null);
    try {
      const invoice = await getInvoice(invoiceId);
      if (invoice?.snapshot.recipientId !== game.user.id) return;
      if (!canRespond(invoice))
        return automatic ? undefined : showNotices(await readOnlyRecord(invoice, windows), notices);
      if (automatic && invoice.status !== "pending" && !invoice.contributions?.length) return;
      const close = () => {
        windows.delete(invoiceId);
        dismissed.add(invoiceId);
      };
      const application = await present(invoice, close, automatic);
      await retainWindow(getInvoice, windows, invoice, application);
      return showNotices(application, notices);
    } finally {
      if (windows.get(invoiceId) === null) windows.delete(invoiceId);
    }
  };
}

export function createPresenter(readInvoice) {
  const windows = new Map();
  const getInvoice = (invoiceId) => readInvoice(game.journal.get(invoiceId));
  const show = windowOpener(getInvoice, windows, new Set());
  async function refresh(invoice) {
    const opened = windows.get(invoice.id);
    if (opened?.application.element?.dataset.grant && !opened.readOnly) {
      if (invoice.status === "processing") return;
      if (invoice.status === "paid" && invoice.snapshot.recipientId === game.user.id) {
        opened.readOnly = true;
        opened.status = "paid";
        return revealGrant(opened.application, invoice, windowContext(invoice, true, false));
      }
    }
    if (opened?.readOnly && opened.status !== invoice.status) {
      await opened.application.close();
      return show(invoice.id);
    }
    if (
      opened &&
      !opened.readOnly &&
      (!canRespond(invoice) || responseRetryKey(invoice) !== opened.retryKey)
    )
      return opened.application.close();
    if (invoice.status === "pending" && canRespond(invoice)) return show(invoice.id, true);
  }
  return { show, refresh };
}

async function retainWindow(getInvoice, windows, invoice, application) {
  const invoiceId = invoice.id;
  const latest = await getInvoice(invoiceId);
  if (
    windows.has(invoiceId) &&
    canRespond(latest) &&
    responseRetryKey(latest) === responseRetryKey(invoice)
  )
    windows.set(invoiceId, { application, retryKey: responseRetryKey(invoice) });
  else await application.close();
}
