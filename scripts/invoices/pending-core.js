export function pendingInvoices(invoices, userId) {
  const addressed = invoices.filter(
    ({ snapshot, status }) =>
      snapshot.recipientId === userId && (status === "pending" || status === "partial"),
  );
  return [...new Map(addressed.map((invoice) => [invoice.id, invoice])).values()];
}
