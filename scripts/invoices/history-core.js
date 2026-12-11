import { priceLines } from "./tender-core.js";

const PAYMENT_ISSUES = new Set([
  "ineligible",
  "invalidContribution",
  "invalidCurrency",
  "invalidReward",
]);

export function historyStatus(status) {
  return PAYMENT_ISSUES.has(status) ? "paymentIssue" : status;
}

export function historyOutcome(invoice) {
  if (invoice.status === "paid")
    return priceLines(invoice.snapshot).some((line) => line.amount > 0) ? "paid" : "accepted";
  return historyStatus(invoice.status);
}

export function filterInvoices(invoices, { actorId, recipientId, status }) {
  return invoices.filter(
    (invoice) =>
      (!actorId || invoice.snapshot.actorId === actorId) &&
      (!recipientId || invoice.snapshot.recipientId === recipientId) &&
      (!status || historyOutcome(invoice) === status),
  );
}
