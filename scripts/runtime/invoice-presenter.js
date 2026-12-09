import { ownsActor, submitResponse } from "../invoices/foundry-invoices.js";
import { acceptsResponse, responseRetryKey } from "../invoices/invoice-core.js";
import { hasStatusEvent } from "../invoices/status-history-core.js";
import { reportError, translate } from "../ui/dialogs.js";
import { openInvoice } from "../ui/invoice-windows.js";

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

function windowOpener(getInvoice, windows, dismissed) {
  const present = receiptPresenter(getInvoice);
  return async (invoiceId, automatic = false) => {
    if (windows.has(invoiceId) || (automatic && dismissed.has(invoiceId))) return;
    windows.set(invoiceId, null);
    try {
      const invoice = await getInvoice(invoiceId);
      if (invoice?.snapshot.recipientId !== game.user.id) return;
      if (!canRespond(invoice))
        return automatic ? undefined : await readOnlyRecord(invoice, windows);
      if (automatic && invoice.status !== "pending" && !invoice.contributions?.length) return;
      const close = () => {
        windows.delete(invoiceId);
        dismissed.add(invoiceId);
      };
      const application = await present(invoice, close, automatic);
      const latest = await getInvoice(invoiceId);
      if (
        windows.has(invoiceId) &&
        canRespond(latest) &&
        responseRetryKey(latest) === responseRetryKey(invoice)
      )
        windows.set(invoiceId, { application, retryKey: responseRetryKey(invoice) });
      else await application.close();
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
