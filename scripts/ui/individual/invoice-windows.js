import { individualTip } from "../currencies/payment-tip.js";
import { tippedPayment } from "../../domains/transactions/settlement/payment-tip-core.js";
import { INVOICE_STATUS } from "../../domains/transactions/invoices/invoice-options-core.js";
import { HISTORY_OUTCOME } from "../../domains/reporting/history/history-options-core.js";
import { installmentRows } from "./installment.js";
import { asCoins } from "../../domains/currencies/conversion/exchange-terms-core.js";
import { hasSecretRewards } from "../../domains/transactions/settlement/reward-visibility-core.js";
import {
  CREATED_EVENT,
  statusEvents,
} from "../../domains/transactions/invoices/status-history-core.js";
import { historyStatus } from "../../domains/reporting/history/history-core.js";
import { MODULE_ID } from "../../core/identity.js";
import {
  chargeProgress,
  supportsContributions,
} from "../../domains/transactions/settlement/contribution-core.js";
import { paymentState } from "../../infrastructure/foundry/foundry-payment.js";
import { resourceBalance } from "../../domains/transactions/settlement/payment-core.js";
import { invoicePane } from "./invoice-pane.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { bindInvoiceResponse, invoiceSubmission } from "./invoice-response.js";
import { recipientContext } from "./recipient-invoice.js";
import { quantityText, quoteDisplay } from "../compose/quotes/quote-display.js";

export const STATUS_KEYS = Object.freeze({
  [INVOICE_STATUS.PENDING]: "Pending",
  [INVOICE_STATUS.PARTIAL]: "PartiallyPaid",
  [INVOICE_STATUS.PAID]: "Paid",
  [INVOICE_STATUS.DENIED]: "Denied",
  [INVOICE_STATUS.PROCESSING]: "Processing",
  [INVOICE_STATUS.INELIGIBLE]: "Ineligible",
  [INVOICE_STATUS.INVALID_CURRENCY]: "InvalidCurrency",
  [INVOICE_STATUS.INVALID_CONTRIBUTION]: "InvalidContribution",
  [INVOICE_STATUS.INVALID_REWARD]: "InvalidReward",
  [INVOICE_STATUS.INSUFFICIENT]: "Insufficient",
});

export function statusText(status) {
  if (
    status === HISTORY_OUTCOME.PAYMENT_ISSUE ||
    (!game.user.isGM && historyStatus(status) === HISTORY_OUTCOME.PAYMENT_ISSUE)
  )
    return translate("HistoryPaymentIssue");

  return translate(STATUS_KEYS[status] ?? "UnknownStatus");
}

function reviewSteps(invoice) {
  if (!game.user.isGM || invoice.status !== INVOICE_STATUS.PROCESSING) return [];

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
  const needsReview = game.user.isGM && invoice.status === INVOICE_STATUS.PROCESSING;
  const responsive = canRespond(invoice);
  const tipped = tippedPayment(invoice);

  return {
    ...invoice.snapshot,
    ...quoteDisplay(invoice.snapshot),
    id: invoice.id,
    statusId: invoice.status,
    declined: invoice.status === INVOICE_STATUS.DENIED,
    status: statusText(invoice.status),
    needsReview,
    hasContributions,
    paidText: tipped
      ? quantityText(tipped)
      : hasContributions && progressText(progress, ({ paid }) => paid, invoice.snapshot.exchange),
    remainingText:
      hasContributions &&
      progressText(progress, ({ remaining }) => remaining, invoice.snapshot.exchange),
    attemptText: needsReview && attemptText(invoice),
    selectable: tracksContributions && responsive,
    selectableLines: tracksContributions && responsive ? installmentRows(invoice) : [],
    steps: reviewSteps(invoice),
    canRespond: responsive,
  };
}

function attemptText(invoice) {
  const amounts = invoice.payment?.amounts;

  return (
    amounts &&
    progressText(
      chargeProgress(invoice, amounts),
      ({ index }) => (amounts.units ?? amounts)[index],
      invoice.snapshot.exchange,
    )
  );
}

function progressText(progress, amountFor, exchange) {
  return quantityText(
    progress.flatMap((row) => {
      const amount = amountFor(row);

      return asCoins(exchange, row.line, amount);
    }),
  );
}

export function windowContext(invoice, readOnly, preview) {
  const display = displayInvoice(invoice, () => !readOnly);
  const fulfilled = invoice.status === INVOICE_STATUS.PAID;
  const secrets = hasSecretRewards(invoice);
  const grantedSecrets = fulfilled && secrets;

  return {
    ...display,
    ...recipientContext(invoice, preview),
    paymentTip: !preview && individualTip(invoice, !readOnly),
    issued: statusEvents(invoice).find((event) => event.type === CREATED_EVENT)?.gameTime?.display,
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

export function invoicePosition() {
  return { width: Math.min(window.innerWidth, 740) };
}

export function openInvoice(invoice, respond, close, render, { readOnly = false, source } = {}) {
  const display = windowContext(invoice, readOnly, false);
  const submit = invoiceSubmission(invoice, respond);

  return invoicePane("invoice", display, {
    id: MODULE_ID + "-invoice-" + invoice.id,
    classes: ["invoices-player-invoice"],
    close,
    source,
    render: (event, app) => {
      bindInvoiceResponse(app, invoice, submit);
      render?.(event, app);
    },
  });
}
