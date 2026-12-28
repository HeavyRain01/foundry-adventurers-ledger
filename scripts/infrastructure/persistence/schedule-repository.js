import { SERIES } from "../../domains/scheduling/series-summary.js";

/** Use the same journal operations and per-series lock as transaction issuance. */
export function scheduleRepository(records, repository) {
  return {
    isAuthority: repository.isAuthority,
    currentUserId: repository.currentUserId,
    isGM: repository.isGM,
    list: () => records.list(SERIES),
    get: (seriesId) => records.get(SERIES, seriesId),
    save: (record) => records.reseal(SERIES, record),
    locked: (seriesId, work) => repository.withIssuanceLock(seriesLock(seriesId), work),
  };
}

export function seriesLock(seriesId) {
  return "series:" + seriesId;
}
