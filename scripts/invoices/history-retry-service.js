import { HISTORY_TYPE } from "../domains/reporting/history/history-options-core.js";
import { SERIES } from "../domains/scheduling/series-summary.js";
import { BATCH_RECORDS, groupQuotes, pairKey } from "./issuance-core.js";
import { scheduleAtRevision } from "../domains/scheduling/schedule-revisions-core.js";

export async function retryMissing(entry, records, repository, deliver) {
  if (!repository.isGM()) return { error: "Forbidden" };
  if (!repository.isAuthority()) return { error: "IssuanceAuthority" };

  const occurrence = entry.invoices[0]?.snapshot.series;
  const series = Boolean(occurrence);

  if (!entry.record || (series ? !occurrence?.occurrence : entry.type !== HISTORY_TYPE.MASS))
    return { error: "HistoryEntryUnavailable" };

  const latest = await records.get(series ? SERIES : BATCH_RECORDS, entry.record.id);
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

/** A displayed selection is never sufficient authority to retry delivery. */
export function historyRetry(repository, load, retry) {
  return async (entryId) => {
    if (!repository.isGM()) return { error: "Forbidden" };

    const query = await load();

    if (!query.current() || !query.header.isGM || !repository.isGM()) return { error: "Forbidden" };

    const entry = query.entry(entryId);

    return entry ? retry(entry) : { error: "HistoryEntryUnavailable" };
  };
}
