import { statusEvents } from "./status-history-core.js";

export function historyOccurrences(invoices) {
  const buckets = new Map();
  const issued = (invoice) =>
    statusEvents(invoice).find((event) => event.type === "created")?.timestamp ?? 0;
  for (const invoice of [...invoices].sort((first, second) => issued(second) - issued(first))) {
    const key = invoice.snapshot.series.occurrence || invoice.id;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(invoice);
  }
  return [...buckets.values()];
}
