export const BATCH = "batch";

export const BATCH_RECORDS = "batches";

export const ISSUANCE_VERSION = 2;

export function pairKey({ actorId, recipientId }) {
  return JSON.stringify([actorId, recipientId]);
}

export function invoicePair({ actorId, actorName, recipientId, recipientName }) {
  return { actorId, actorName, recipientId, recipientName };
}

export function groupQuotes(record) {
  if (record.recipients) return record.recipients.map((pair) => ({ ...record.quote, ...pair }));

  return record.quotes ?? [record.quote];
}
