import { INVOICE_STATUS } from "./invoice-options-core.js";

export function pendingInvoices(invoices, userId, isGM = false) {
  const addressedInvoices = invoices.filter(
    ({ snapshot, status }) =>
      (isGM || snapshot.recipientId === userId) &&
      (status === INVOICE_STATUS.PENDING || status === INVOICE_STATUS.PARTIAL),
  );

  return [...new Map(addressedInvoices.map((invoice) => [invoice.id, invoice])).values()];
}
