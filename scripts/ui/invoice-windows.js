import { hasSecretRewards } from "../invoices/reward-visibility-core.js";
import { historyStatus } from "../invoices/history-core.js";
import { MODULE_ID } from "../core/identity.js";
import { chargeProgress, supportsContributions } from "../invoices/contribution-core.js";
import { paymentState } from "../invoices/foundry-payment.js";
import { resourceBalance } from "../invoices/payment-core.js";
import { dialog, translate } from "./dialogs.js";
import { bindInvoiceResponse, invoiceSubmission } from "./invoice-response.js";
import { recipientContext } from "./recipient-invoice.js";
import { quantityText, quoteDisplay } from "./quote-display.js";

export const STATUS_KEYS = Object.freeze({
  pending: "Pending",
  partial: "PartiallyPaid",
  paid: "Paid",
  denied: "Denied",
  processing: "Processing",
  ineligible: "Ineligible",
  invalidCurrency: "InvalidCurrency",
  invalidContribution: "InvalidContribution",
  invalidReward: "InvalidReward",
  insufficient: "Insufficient",
});

export function statusText(status) {
  if (status === "paymentIssue" || (!game.user.isGM && historyStatus(status) === "paymentIssue"))
    return translate("HistoryPaymentIssue");
  return translate(STATUS_KEYS[status] ?? "UnknownStatus");
}

function reviewSteps(invoice) {
  if (!game.user.isGM || invoice.status !== "processing") return [];
  const actor = game.actors.get(invoice.snapshot.actorId);
  const current = actor ? paymentState(actor) : null;
  return (invoice.payment?.steps ?? []).map((step, index) => ({
    ...step,
    current: (current && resourceBalance(step, current)) ?? translate("Unavailable"),
    writeStatus: translate(index < invoice.payment.confirmed ? "Confirmed" : "Unconfirmed"),
  }));
}

export function displayInvoice(invoice, canRespond) {
  const tracksContributions = supportsContributions(invoice.snapshot);
  const progress = tracksContributions ? chargeProgress(invoice) : [];
  const hasContributions = Boolean(invoice.contributions?.length);
  const needsReview = game.user.isGM && invoice.status === "processing";
  const responsive = canRespond(invoice);
  return {
    ...invoice.snapshot,
    ...quoteDisplay(invoice.snapshot),
    id: invoice.id,
    statusId: invoice.status,
    declined: invoice.status === "denied",
    status: statusText(invoice.status),
    needsReview,
    hasContributions,
    paidText: hasContributions && progressText(progress, ({ paid }) => paid),
    remainingText: hasContributions && progressText(progress, ({ remaining }) => remaining),
    attemptText:
      needsReview &&
      invoice.payment?.amounts &&
      progressText(progress, ({ index }) => invoice.payment.amounts[index]),
    selectable: tracksContributions && responsive,
    selectableLines: progress.filter(({ remaining }) => remaining > 0),
    steps: reviewSteps(invoice),
    canRespond: responsive,
  };
}

function progressText(progress, amountFor) {
  return quantityText(
    progress.flatMap((row) => {
      const amount = amountFor(row);
      return amount ? [{ ...row.line, amount }] : [];
    }),
  );
}

function responseButtons(display, submit) {
  const actions = [
    ["deny", "Decline"],
    ["accept", display.priceText ? "PayFullBalance" : "InvoiceAccept"],
  ];
  if (display.selectable) actions.push(["contribute", "PaySelected"]);
  return actions.map(([action, key]) => ({
    action,
    label: translate(key),
    default: action === "accept",
    type: action === "deny" ? "button" : "submit",
    callback: (event, button, app) => submit(action, app),
  }));
}

export function windowContext(invoice, readOnly, preview) {
  const display = displayInvoice(invoice, () => !readOnly);
  const fulfilled = invoice.status === "paid";
  const secrets = hasSecretRewards(invoice);
  const grantedSecrets = fulfilled && secrets;
  return {
    ...display,
    ...recipientContext(invoice, preview),
    readOnly,
    showRecord: (readOnly || display.hasContributions) && !grantedSecrets,
    showCharges: !readOnly || grantedSecrets,
    showRewards: !readOnly || secrets,
    hasSecrets: secrets,
    grantedSecrets,
    received: fulfilled && !secrets && display.rewardText,
    confirmed:
      display.paidText || (fulfilled && display.priceText) || translate("NoConfirmedPayment"),
    remaining: display.remainingText || (fulfilled ? translate("None") : display.priceText),
  };
}

const invoiceClasses = ["invoices-dialog", "invoices-editor-dialog", "invoices-player-invoice"];

export function invoicePosition() {
  return { width: Math.min(window.innerWidth, 740) };
}

export function openInvoice(
  invoice,
  respond,
  close,
  render,
  { readOnly = false, arriving = false } = {},
) {
  const display = windowContext(invoice, readOnly, false);
  const submit = invoiceSubmission(invoice, respond);
  const buttons = invoiceButtons(display, submit, readOnly);
  const opener = document.activeElement;
  return dialog("invoice", translate("Incoming"), display, buttons, {
    id: `${MODULE_ID}-invoice-${invoice.id}`,
    classes: arriving ? [...invoiceClasses, "invoices-player-invoice--arriving"] : invoiceClasses,
    window: { title: translate("Title") },
    position: invoicePosition(),
    form: { closeOnSubmit: false },
    close: () => {
      close?.();
      if (opener?.isConnected) opener.focus();
    },
    render: (event, app) => {
      bindInvoiceResponse(app, invoice, submit);
      render?.(event, app);
    },
  });
}

function invoiceButtons(display, submit, readOnly) {
  return readOnly
    ? [
        {
          action: "close",
          label: translate("Close"),
          callback: (event, button, app) => app.close(),
        },
      ]
    : responseButtons(display, submit);
}
