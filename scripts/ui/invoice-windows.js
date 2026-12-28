import { HISTORY_OUTCOME } from "../domains/reporting/history/history-options-core.js";
import { installmentRows } from "./installment.js";
import { asCoins } from "../domains/currencies/conversion/exchange-terms-core.js";
import { hasSecretRewards } from "../invoices/reward-visibility-core.js";
import { CREATED_EVENT, statusEvents } from "../invoices/status-history-core.js";
import { historyStatus } from "../domains/reporting/history/history-core.js";
import { MODULE_ID } from "../core/identity.js";
import { chargeProgress, supportsContributions } from "../invoices/contribution-core.js";
import { paymentState } from "../infrastructure/foundry/foundry-payment.js";
import { resourceBalance } from "../invoices/payment-core.js";
import { invoicePane } from "./invoice-pane.js";
import { translate } from "./dialogs.js";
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
  if (
    status === HISTORY_OUTCOME.PAYMENT_ISSUE ||
    (!game.user.isGM && historyStatus(status) === HISTORY_OUTCOME.PAYMENT_ISSUE)
  )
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
    paidText:
      hasContributions && progressText(progress, ({ paid }) => paid, invoice.snapshot.exchange),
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
  const fulfilled = invoice.status === "paid";
  const secrets = hasSecretRewards(invoice);
  const grantedSecrets = fulfilled && secrets;

  return {
    ...display,
    ...recipientContext(invoice, preview),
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
