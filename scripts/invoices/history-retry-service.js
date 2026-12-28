import { SERIES } from "../domains/scheduling/series-summary.js";
import { groupQuotes, pairKey } from "./issuance-core.js";
import { scheduleAtRevision } from "../domains/scheduling/schedule-revisions-core.js";

export async function retryMissing(entry, records, repository, deliver) {
  if (!repository.isGM()) return { error: "Forbidden" };
  if (!repository.isAuthority()) return { error: "IssuanceAuthority" };

  const occurrence = entry.invoices[0]?.snapshot.series;
  const series = Boolean(occurrence);

  if (!entry.record || (series ? !occurrence?.occurrence : entry.type !== "mass"))
    return { error: "HistoryEntryUnavailable" };

  const latest = await records.get(series ? SERIES : "batches", entry.record.id);
  const record = series && latest ? scheduleAtRevision(latest, occurrence.revision) : latest;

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
