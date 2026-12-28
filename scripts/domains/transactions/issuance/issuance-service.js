import { SCHEDULE_MODE } from "../../scheduling/schedule-options-core.js";
import { SERIES, seriesSummaries } from "../../scheduling/series-summary.js";
import { issueOnce } from "./issuance-delivery-service.js";
import { retryMissing } from "./history-retry-service.js";
import { dueOccurrence } from "../../scheduling/occurrences-core.js";
import { initialSchedule, scheduleAtRevision } from "../../scheduling/schedule-revisions-core.js";
import {
  BATCH,
  BATCH_RECORDS,
  groupQuotes,
  invoicePair,
  ISSUANCE_VERSION,
  pairKey,
} from "./issuance-core.js";

const GROUP_NAME_LIMIT = 100;
const SCHEDULE_TEXT_LIMIT = 500;
const OCCURRENCE_LIMIT = 200;
const MIN_BATCH_RECIPIENTS = 2;

function validName(groupName) {
  const name = typeof groupName === "string" && groupName.trim();

  return name && name.length <= GROUP_NAME_LIMIT ? name : null;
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
  return typeof label === "string" && label.trim().length <= SCHEDULE_TEXT_LIMIT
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
      ...(series.timer?.preset === SCHEDULE_MODE.ONCE && { once: true }),
      issued: repository.captureGameTime?.()?.display,
      planned: scheduleText(timing?.planned),
      occurrenceTime: scheduleText(timing?.occurrenceTime),
    },
  };
}

function canIssue(timer, repository, occurrence, early) {
  if (!timer) return true;

  const key = repository.scheduleKey();
  const now = early ? undefined : repository.worldSeconds();

  return dueOccurrence(timer, key, now, occurrence, early);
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
  if (typeof occurrence !== "string" || !occurrence.trim() || occurrence.length > OCCURRENCE_LIMIT)
    return { error: "InvalidOccurrence" };

  const current = await records.get(SERIES, seriesId);

  if (!current) return { error: "MissingSeries" };
  if (current.cancelled || !canIssue(current.timer, repository, occurrence, early))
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
    return issueOnce(repository, invoices, quotes[0], SERIES, group(quotes[0]));

  const outcomes = [];

  for (const quote of quotes) {
    const key = JSON.stringify([occurrence, pairKey(quote)]);

    outcomes.push(await issueOnce(repository, invoices, quote, SERIES, group(quote), key));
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
  if (prepared.recipients.length < MIN_BATCH_RECIPIENTS) return { error: "BatchNeedsRecipients" };

  const batch = await records.create(BATCH_RECORDS, { ...prepared, name });

  if (!batch) throw Error("Could not save the invoice batch.");

  return { batchId: batch.id };
}

async function deliverBatch(records, repository, invoices, batchId, onIssued) {
  if (!repository.isGM()) return { error: "Forbidden" };
  if (!repository.isAuthority()) return { error: "IssuanceAuthority" };

  const batch = await records.get(BATCH_RECORDS, batchId);

  if (!batch) return { error: "MissingBatch" };

  let remaining = 0;
  let held = 0;

  for (const snapshot of groupQuotes(batch)) {
    const group = { id: batch.id, occurrence: pairKey(snapshot) };

    try {
      const delivery = await issueOnce(repository, invoices, snapshot, BATCH, group);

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
      return issueOnce(repository, invoices, quote, BATCH, {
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
    const key = JSON.stringify([series.occurrence, pair]);

    return issueOnce(repository, invoices, quote, SERIES, group, key);
  });
}

export function createIssuanceService(records, repository, invoices) {
  return {
    listSeries: async () => seriesSummaries(await records.list(SERIES)),
    createSeries: (definition, timestamp) =>
      records.create(SERIES, initialSchedule(definition, repository.currentUserId(), timestamp)),
    retryMissing: (entry) => retryEntry(entry, records, repository, invoices),
    historySeries: () => records.list(SERIES),
    listBatches: () => records.list(BATCH_RECORDS),
    issueEarly: (seriesId, occurrence, timing) =>
      issueOccurrence(records, repository, invoices, seriesId, occurrence, timing, true),
    issueOccurrence: (seriesId, occurrence, timing) =>
      issueOccurrence(records, repository, invoices, seriesId, occurrence, timing),
    sendBatch: (...args) => sendBatch(records, repository, invoices, ...args),
  };
}
