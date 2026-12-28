import { HISTORY_OUTCOME } from "./history-options-core.js";
import { priceLines } from "../../../invoices/invoice-core.js";

const PAYMENT_ISSUES = new Set([
  "ineligible",
  "invalidContribution",
  "invalidCurrency",
  "invalidReward",
]);

export function historyStatus(status) {
  return PAYMENT_ISSUES.has(status) ? HISTORY_OUTCOME.PAYMENT_ISSUE : status;
}

export function historyOutcome(invoice) {
  if (invoice.status === "paid")
    return priceLines(invoice.snapshot).some((line) => line.amount > 0)
      ? HISTORY_OUTCOME.PAID
      : HISTORY_OUTCOME.ACCEPTED;

  return historyStatus(invoice.status);
}

export function historyParticipants(invoice) {
  if (!invoice.shared) return [invoice.snapshot];
  if (!invoice.viewer) return invoice.shared.shares;

  return invoice.shared.shares.filter((pair) => pair.recipientId === invoice.viewer);
}

export function filterInvoices(invoices, { actorId, recipientId, status }) {
  return invoices.filter(
    (invoice) =>
      historyParticipants(invoice).some(
        (pair) =>
          (!actorId || pair.actorId === actorId) &&
          (!recipientId || pair.recipientId === recipientId),
      ) &&
      (!status || historyOutcome(invoice) === status),
  );
}
