export function receiptRows(invoice, viewer) {
  const { shared, snapshot } = invoice;

  if (shared) {
    if (shared.status !== "paid") return [];

    return (shared.plans ?? shared.receipts ?? []).flatMap(({ actorId, receipt }) => {
      const actor = shared.shares.find((row) => row.actorId === actorId);

      if (!receipt || !actor || (!viewer.isGM && actor.recipientId !== viewer.id)) return [];

      return [{ name: actor.actorName, actorId, receipt }];
    });
  }
  if (!viewer.isGM && snapshot.recipientId !== viewer.id) return [];

  const payments = invoice.contributions?.length
    ? invoice.contributions
    : invoice.status === "paid"
      ? [invoice.payment]
      : [];

  return payments.flatMap((entry, index) =>
    entry?.receipt
      ? [
          {
            receipt: entry.receipt,
            name:
              payments.length > 1 || invoice.status !== "paid"
                ? "#" + (index + 1)
                : snapshot.actorName,
          },
        ]
      : [],
  );
}
