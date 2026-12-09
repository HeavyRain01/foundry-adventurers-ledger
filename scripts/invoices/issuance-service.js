import { listSeries } from "./series-summary.js";
import { issueOnce } from "./issuance-delivery-service.js";
import { retryMissing } from "./history-retry-service.js";
import { scheduleAtRevision } from "./schedule-revisions-core.js";
import { groupQuotes, invoicePair, ISSUANCE_VERSION, pairKey } from "./issuance-core.js";

function validName(groupName) {
  const name = typeof groupName === "string" && groupName.trim();
  return name && name.length <= 100 ? name : null;
}

export async function prepareGroup(invoices, details, additional, expected) {
  const prepared = await invoices.confirmQuote(details, expected);
  if (prepared.error) return prepared;
  const quote = prepared.snapshot;
  const pairs = new Map(additional.map((pair) => [pairKey(pair), pair]));
  pairs.delete(pairKey(quote));
  const recipients = [invoicePair(quote)];
  for (const { actorId, recipientId } of pairs.values()) {
    const retargeted = invoices.retarget(quote, actorId, recipientId);
    if (retargeted.error) return retargeted;
    recipients.push(invoicePair(retargeted.snapshot));
  }
  return { version: ISSUANCE_VERSION, quote, recipients };
}

function scheduleText(label) {
  return typeof label === "string" && label.trim().length <= 500
    ? label.trim() || undefined
    : undefined;
}

function occurrenceGroup(series, occurrence, timing, repository, recipientId) {
  return {
    id: series.id,
    name: series.name,
    occurrence,
    revision: series.revisionNumber ?? series.revisions?.at(-1)?.number ?? 1,
    schedule: {
      version: 1,
      ...repository.publicScheduleLink?.(series, recipientId),
      days: series.days,
      manual: !series.trigger && !series.timer,
      ...(series.timer?.preset === "once" && { once: true }),
      issued: repository.captureGameTime?.()?.display,
      planned: scheduleText(timing?.planned),
      occurrenceTime: scheduleText(timing?.occurrenceTime),
    },
  };
}

async function issueOccurrence(
  records,
  repository,
  invoices,
  seriesId,
  occurrence,
  timing,
  early = false,
) {
  if (!repository.isGM()) return { error: "Forbidden" };
  if (!repository.isAuthority()) return { error: "IssuanceAuthority" };
  if (typeof seriesId !== "string" || !/^[a-zA-Z0-9]{16}$/.test(seriesId))
    return { error: "MissingSeries" };
  if (typeof occurrence !== "string" || !occurrence.trim() || occurrence.length > 200)
    return { error: "InvalidOccurrence" };
  const current = await records.get("series", seriesId);
  if (!current) return { error: "MissingSeries" };
  if (current.cancelled || !dueOccurrence(current.timer, repository, occurrence, early))
    return { error: "InvalidOccurrence" };
  const series = await occurrenceVersion(records, repository, current, occurrence);
  if (!series) return { error: "ScheduleChanged" };
  const group = (quote) =>
    occurrenceGroup(series, occurrence, timing, repository, quote.recipientId);
  return deliverOccurrence(repository, invoices, groupQuotes(series), group, occurrence);
}

async function occurrenceVersion(records, repository, current, occurrence) {
  if (!records.pinOccurrence) return current;
  let version;
  await repository.withIssuanceLock("version:" + current.id, async () => {
    version = await records.pinOccurrence(current, occurrence);
  });
  if (!version) return null;
  if (version === (current.revisions?.at(-1)?.number ?? 1)) return current;
  return scheduleAtRevision(current, version);
}
async function deliverOccurrence(repository, invoices, quotes, group, occurrence) {
  if (quotes.length === 1)
    return issueOnce(repository, invoices, quotes[0], "series", group(quotes[0]));
  const outcomes = [];
  for (const quote of quotes) {
    const key = JSON.stringify([occurrence, pairKey(quote)]);
    outcomes.push(await issueOnce(repository, invoices, quote, "series", group(quote), key));
  }
  const error = outcomes.find((outcome) => outcome.error);
  return (
    error ?? {
      invoiceId: outcomes[0].invoiceId,
      invoiceIds: outcomes.map(({ invoiceId }) => invoiceId),
      created: outcomes.some(({ created }) => created),
      ...(outcomes.some(({ held }) => held) && { held: true }),
    }
  );
}

async function createBatch(records, invoices, details, additional, expected) {
  const name = validName(details.groupName);
  if (!name) return { error: "InvalidBatch" };
  const prepared = await prepareGroup(invoices, details, additional, expected);
  if (prepared.error) return prepared;
  if (prepared.recipients.length < 2) return { error: "BatchNeedsRecipients" };
  const batch = await records.create("batches", { ...prepared, name });
  if (!batch) throw Error("Could not save the invoice batch.");
  return { batchId: batch.id };
}

async function deliverBatch(records, repository, invoices, batchId, onIssued) {
  if (!repository.isGM()) return { error: "Forbidden" };
  if (!repository.isAuthority()) return { error: "IssuanceAuthority" };
  const batch = await records.get("batches", batchId);
  if (!batch) return { error: "MissingBatch" };
  let remaining = 0;
  let held = 0;
  for (const snapshot of groupQuotes(batch)) {
    const group = { id: batch.id, occurrence: pairKey(snapshot) };
    try {
      const delivery = await issueOnce(repository, invoices, snapshot, "batch", group);
      if (delivery.error) remaining++;
      if (delivery.held) held++;
      if (delivery.invoiceId && !delivery.held) onIssued?.(snapshot, delivery.invoiceId);
    } catch (error) {
      console.error(error);
      remaining++;
    }
  }
  return { batchId, remaining, ...(held && { held }) };
}

async function sendBatch(records, repository, invoices, details, additional, expected, onIssued) {
  if (!repository.isGM()) return { error: "Forbidden" };
  if (!repository.isAuthority()) return { error: "IssuanceAuthority" };
  const batch = await createBatch(records, invoices, details, additional, expected);
  if (batch.error) return batch;
  try {
    return {
      ...batch,
      ...(await deliverBatch(records, repository, invoices, batch.batchId, onIssued)),
    };
  } catch (error) {
    console.error(error);
    return { ...batch, error: "BatchDeliveryUnconfirmed" };
  }
}

function retryEntry(entry, records, repository, invoices) {
  return retryMissing(entry, records, repository, (quote, record, series, pair) => {
    if (!series)
      return issueOnce(repository, invoices, quote, "batch", {
        id: record.id,
        occurrence: pair,
      });
    const group = occurrenceGroup(
      record,
      series.occurrence,
      series.schedule,
      repository,
      quote.recipientId,
    );
    return issueOnce(
      repository,
      invoices,
      quote,
      "series",
      group,
      JSON.stringify([series.occurrence, pair]),
    );
  });
}

export function createIssuanceService(records, repository, invoices) {
  return {
    listSeries: () => listSeries(records),
    retryMissing: (entry) => retryEntry(entry, records, repository, invoices),
    historySeries: () => records.list("series"),
    listBatches: () => records.list("batches"),
    issueEarly: (seriesId, occurrence, timing) =>
      issueOccurrence(records, repository, invoices, seriesId, occurrence, timing, true),
    issueOccurrence: (seriesId, occurrence, timing) =>
      issueOccurrence(records, repository, invoices, seriesId, occurrence, timing),
    sendBatch: (...args) => sendBatch(records, repository, invoices, ...args),
  };
}

function dueOccurrence(timer, repository, occurrence, early) {
  return (
    !timer ||
    (timer.key === repository.scheduleKey() &&
      Number.isFinite(timer.due) &&
      (early || timer.due <= repository.worldSeconds()) &&
      occurrence === "world:" + timer.due)
  );
}
