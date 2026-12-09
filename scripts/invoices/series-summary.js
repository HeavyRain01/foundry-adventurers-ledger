export async function listSeries(records) {
  const series = await records.list("series");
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
