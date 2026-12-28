import { invoicePair } from "../transactions/issuance/issuance-core.js";
import {
  CREATED_EVENT,
  STATUS_HISTORY_VERSION,
  FULFILLMENT_EVENT,
} from "../transactions/invoices/status-history-core.js";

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
        history: {
          version: STATUS_HISTORY_VERSION,
          events: [{ type: CREATED_EVENT, ...record.issue }],
        },
      };
    });
}

/** Match a journal of confirmed writes to the permitted Actors. Allocation indices
 * span Price then Rewards. Older movements had only the Actor's approved split.
 * No pending plans, inferred times or recovery steps enter this projection.
 */
export function confirmedTransfers(movements, actors) {
  return movements.flatMap((movement) => {
    const share = actors.find((actor) => actor.actorId === movement.actorId);

    if (!share) return [];

    const allocations = movement.allocations ?? shareAllocations(share);

    return [{ movement, share, allocations }];
  });
}

export function shareAllocations(share) {
  return share.amounts.map((amount, index) => ({ index, amount }));
}

function datedTransfers(record) {
  if (record.movements?.length) return record.movements;
  // Statistics can only date a legacy split with a recorded settlement.
  if (record.status !== "paid" || !record.settled) return [];

  return record.shares
    .filter((share) => share.amounts.some(Boolean))
    .map(({ actorId }) => ({ ...record.settled, actorId }));
}

function transferredLines(lines, offset, { allocations, movement }) {
  return allocations.flatMap(({ index, amount }) => {
    const line = lines[index - offset];

    if (!line || (!movement.allocations && !amount)) return [];

    return [{ ...line, amount }];
  });
}

/** Statistics counts one transaction ID across its dated Actor movements. */
export function sharedMovements(invoice) {
  const { shared, viewer } = invoice;

  if (!shared) return [invoice];

  const actors = shared.shares.filter((share) => !viewer || share.recipientId === viewer);
  const { lines, rewards } = shared.snapshot;

  return confirmedTransfers(datedTransfers(shared), actors).map((transfer) => ({
    id: invoice.id,
    status: "paid",
    snapshot: {
      ...shared.snapshot,
      ...invoicePair(transfer.share),
      lines: transferredLines(lines, 0, transfer),
      rewards: transferredLines(rewards, lines.length, transfer),
    },
    history: {
      version: STATUS_HISTORY_VERSION,
      events: [{ ...transfer.movement, type: FULFILLMENT_EVENT.FULL }],
    },
  }));
}
