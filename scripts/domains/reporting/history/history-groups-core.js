import { createdEvent } from "./history-entries-core.js";

export function historyOccurrences(invoices) {
  const buckets = new Map();
  const issued = (invoice) => createdEvent(invoice)?.timestamp ?? 0;

  for (const invoice of [...invoices].sort((first, second) => issued(second) - issued(first))) {
    const key = invoice.snapshot.series.occurrence || invoice.id;

    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(invoice);
  }

  return [...buckets.values()];
}
