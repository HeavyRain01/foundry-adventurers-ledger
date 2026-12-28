import { ownsActor, submitResponse } from "../invoices/foundry-invoices.js";
import { acceptsResponse, responseRetryKey } from "../invoices/invoice-core.js";
import { hasStatusEvent } from "../invoices/status-history-core.js";
import { reportError, translate } from "../infrastructure/foundry/client-messages.js";
import { showNotices } from "../ui/notifications/invoice-reminders.js";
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
  return async (displayedInvoice, decision, amounts, comment, tender) => {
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
      tender,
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

function presentWithReceipt(invoice, sendResponse, recordView, close, source) {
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
    { source },
  );
}

async function readOnlyRecord(invoice, windows, source) {
  const record = await openInvoice(invoice, null, () => windows.delete(invoice.id), null, {
    readOnly: true,
    source,
  });

  if (!record) return;
  windows.set(invoice.id, { application: record, readOnly: true, status: invoice.status });

  return record;
}

function receiptPresenter(getInvoice) {
  const sendResponse = responseSender(getInvoice);
  const recordView = viewRecorder();

  return (invoice, close, source) =>
    presentWithReceipt(invoice, sendResponse, recordView, close, source);
}

async function foreground(invoiceId, windows, getInvoice, source) {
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
  await opened.application.bringToFront(source);

  return latest;
}

function windowOpener(getInvoice, windows) {
  const present = receiptPresenter(getInvoice);

  return async (invoiceId, notices, source) => {
    if (windows.has(invoiceId)) {
      const current = await foreground(invoiceId, windows, getInvoice, source);

      if (windows.has(invoiceId)) return showNotices(windows.get(invoiceId)?.application, current);
    }
    windows.set(invoiceId, null);
    try {
      const invoice = await getInvoice(invoiceId);

      if (invoice?.snapshot.recipientId !== game.user.id) return;
      if (!canRespond(invoice))
        return showNotices(await readOnlyRecord(invoice, windows, source), invoice);

      const application = await present(invoice, () => windows.delete(invoiceId), source);

      if (!application) return;

      const latest = await retainWindow(getInvoice, windows, invoice, application);

      return showNotices(application, latest);
    } finally {
      if (windows.get(invoiceId) === null) windows.delete(invoiceId);
    }
  };
}

export function createPresenter(readInvoice) {
  const windows = new Map();
  const getInvoice = (invoiceId) => readInvoice(game.journal.get(invoiceId));
  const show = windowOpener(getInvoice, windows);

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
      const visible = opened.application.element.checkVisibility();

      await opened.application.close();
      if (visible) return show(invoice.id);

      return;
    }
    if (
      opened &&
      !opened.readOnly &&
      (!canRespond(invoice) || responseRetryKey(invoice) !== opened.retryKey)
    )
      return opened.application.close();
    if (opened) await showNotices(opened.application, invoice);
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
  else return application.close();

  return latest;
}
