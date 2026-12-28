export const SERIES = "series";

/** Public listSeries projection. Omit private quote, notice and revision data. */
export function seriesSummaries(series) {
  return series.map(
    ({ id: seriesId, name, days, quote, trigger, recipients, timer, cancelled }) => ({
      ...(timer && { timer }),
      ...(cancelled && { cancelled }),
      id: seriesId,
      name,
      days,
      actorId: quote.actorId,
      recipientId: quote.recipientId,
      actorName: quote.actorName,
      recipientName: quote.recipientName,
      trigger,
      ...(recipients?.length > 1 && { recipients }),
    }),
  );
}

export function sharedSchedules(records) {
  return records
    .filter((row) => row.timer)
    .map((row) => ({
      id: row.id,
      shared: row,
      name: row.snapshot.title || row.snapshot.catalog?.service?.name,
      timer: row.timer,
      quote: row.snapshot,
      recipients: row.shares,
      cancelled: row.status === "cancelled" && !row.issue,
      completed: !!row.issue,
    }));
}
