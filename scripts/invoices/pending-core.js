export function pendingInvoices(invoices, userId, isGM = false) {
  const addressedInvoices = invoices.filter(
    ({ snapshot, status }) =>
      (isGM || snapshot.recipientId === userId) && (status === "pending" || status === "partial"),
  );
  return [...new Map(addressedInvoices.map((invoice) => [invoice.id, invoice])).values()];
}
