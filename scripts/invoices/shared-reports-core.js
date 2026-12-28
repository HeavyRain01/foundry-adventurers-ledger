import { invoicePair } from "./issuance-core.js";
import { FULFILLMENT_EVENT } from "./status-history-core.js";

export function sharedHistory(records, userId) {
  return records
    .filter(
      (record) =>
        record.issue && record.shares.some((share) => !userId || share.recipientId === userId),
    )
    .map((record) => {
      const subject = record.shares.find((share) => !userId || share.recipientId === userId);
      const status =
        record.status === "cancelled"
          ? "denied"
          : ["pending", "paid"].includes(record.status)
            ? record.status
            : "processing";

      return {
        id: record.id,
        status,
        shared: record,
        viewer: userId,
        snapshot: { ...record.snapshot, ...invoicePair(subject) },
        history: { version: 1, events: [{ type: "created", ...record.issue }] },
      };
    });
}

function transferredAmounts(share, movement) {
  return (lines, offset = 0) =>
    movement.allocations
      ? movement.allocations.flatMap(({ index, amount }) =>
          lines[index - offset] ? [{ ...lines[index - offset], amount }] : [],
        )
      : lines.flatMap((line, index) =>
          share.amounts[index + offset] ? [{ ...line, amount: share.amounts[index + offset] }] : [],
        );
}

function confirmedTransfers(record) {
  if (record.movements?.length) return record.movements;
  // Paid snapshots from before the transfer journal have only the final split.
  if (record.status !== "paid" || !record.settled) return [];

  return record.shares
    .filter((share) => share.amounts.some(Boolean))
    .map(({ actorId }) => ({ ...record.settled, actorId }));
}

export function sharedMovements(invoice) {
  const { shared, viewer } = invoice;

  if (!shared) return [invoice];

  return confirmedTransfers(shared).flatMap((movement) => {
    const share = shared.shares.find((row) => row.actorId === movement.actorId);

    if (!share || (viewer && share.recipientId !== viewer)) return [];

    const amounts = transferredAmounts(share, movement);

    return [
      {
        id: invoice.id,
        status: "paid",
        snapshot: {
          ...shared.snapshot,
          ...invoicePair(share),
          lines: amounts(shared.snapshot.lines),
          rewards: amounts(shared.snapshot.rewards, shared.snapshot.lines.length),
        },
        history: { version: 1, events: [{ ...movement, type: FULFILLMENT_EVENT.FULL }] },
      },
    ];
  });
}
