import { groupQuotes, pairKey } from "./issuance-core.js";

export async function retryMissing(entry, records, repository, deliver) {
  if (!repository.isGM()) return { error: "Forbidden" };
  if (!repository.isAuthority()) return { error: "IssuanceAuthority" };
  const series = entry.type === "combined";
  const occurrence = entry.invoices[0]?.snapshot.series;
  if (!entry.record || (series ? !occurrence?.occurrence : entry.type !== "mass"))
    return { error: "HistoryEntryUnavailable" };
  const record = await records.get(series ? "series" : "batches", entry.record.id);
  if (!record) return { error: series ? "MissingSeries" : "MissingBatch" };
  const missing = new Set(entry.unsent.map(pairKey));
  const failures = [];
  for (const quote of groupQuotes(record)) {
    const pair = pairKey(quote);
    if (!missing.has(pair)) continue;
    try {
      const outcome = await deliver(quote, record, series && occurrence, pair);
      if (outcome.error) failures.push({ pair, error: outcome.error });
    } catch {
      failures.push({ pair, error: "HistoryRetryUnconfirmed" });
    }
  }
  return { failures };
}
