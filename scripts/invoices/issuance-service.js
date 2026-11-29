import { groupQuotes, invoicePair, ISSUANCE_VERSION, pairKey } from "./issuance-core.js";

function validName(groupName) {
  const name = typeof groupName === "string" && groupName.trim();
  return name && name.length <= 100 ? name : null;
}

async function documentId(groupType, groupId, occurrence) {
  const input = new TextEncoder().encode(JSON.stringify([groupType, groupId, occurrence]));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", input)).slice(0, 10);
  const number = BigInt(
    `0x${Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("")}`,
  );
  return number.toString(36).padStart(16, "0");
}

async function existing(repository, invoiceId, groupType, group, snapshot) {
  const document = await repository.freshDocument(invoiceId);
  if (!document) return null;
  const invoice = await repository.read(document);
  const association = invoice?.snapshot[groupType];
  if (
    association?.id !== group.id ||
    association?.occurrence !== group.occurrence ||
    pairKey(invoice.snapshot) !== pairKey(snapshot)
  )
    throw Error("The scheduled invoice document ID is already occupied.");
  return { invoiceId, created: false };
}

async function issueLocked(repository, invoices, snapshot, groupType, group, invoiceId) {
  const lookup = () => existing(repository, invoiceId, groupType, group, snapshot);
  const prior = await lookup();
  if (prior) return prior;
  const refreshed = await invoices.refreshQuote(snapshot);
  if (refreshed.error) return refreshed;
  if (!repository.isAuthority()) return { error: "IssuanceAuthority" };
  try {
    const saved = await repository.save({ ...refreshed.snapshot, [groupType]: group }, invoiceId);
    if (saved) return { invoiceId: saved.id, created: true };
  } catch (error) {
    const confirmed = await lookup();
    if (confirmed) return confirmed;
    throw error;
  }
  const confirmed = await lookup();
  if (confirmed) return confirmed;
  throw Error("Could not save the scheduled invoice.");
}

async function issueOnce(repository, invoices, snapshot, groupType, group, key = group.occurrence) {
  const invoiceId = await documentId(groupType, group.id, key);
  let outcome = { error: "IssuanceAuthority" };
  await repository.withIssuanceLock(`issuance:${invoiceId}`, async () => {
    outcome = await issueLocked(repository, invoices, snapshot, groupType, group, invoiceId);
  });
  return outcome;
}

async function prepareGroup(invoices, details, additional, expected) {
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

async function createSeries(records, invoices, details, additional, expected) {
  const name = validName(details.groupName);
  const days = Number(details.repeatDays);
  if (!name || !Number.isSafeInteger(days) || days < 1 || days > 3650)
    return { error: "InvalidSeries" };
  const prepared = await prepareGroup(invoices, details, additional, expected);
  if (prepared.error) return prepared;
  const series = await records.create("series", {
    ...prepared,
    name,
    days,
  });
  if (!series) throw Error("Could not save the recurring series.");
  return { seriesId: series.id };
}

async function issueOccurrence(records, repository, invoices, seriesId, occurrence) {
  if (!repository.isGM()) return { error: "Forbidden" };
  if (!repository.isAuthority()) return { error: "IssuanceAuthority" };
  if (typeof seriesId !== "string" || !/^[a-zA-Z0-9]{16}$/.test(seriesId))
    return { error: "MissingSeries" };
  if (typeof occurrence !== "string" || !occurrence.trim() || occurrence.length > 200)
    return { error: "InvalidOccurrence" };
  const series = await records.get("series", seriesId);
  if (!series) return { error: "MissingSeries" };
  const group = { id: series.id, name: series.name, occurrence };
  const quotes = groupQuotes(series);
  if (quotes.length === 1) return issueOnce(repository, invoices, quotes[0], "series", group);
  const outcomes = [];
  for (const quote of quotes) {
    const key = JSON.stringify([occurrence, pairKey(quote)]);
    outcomes.push(await issueOnce(repository, invoices, quote, "series", group, key));
  }
  const error = outcomes.find((outcome) => outcome.error);
  return (
    error ?? {
      invoiceId: outcomes[0].invoiceId,
      invoiceIds: outcomes.map(({ invoiceId }) => invoiceId),
      created: outcomes.some(({ created }) => created),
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

async function deliverBatch(records, repository, invoices, batchId) {
  if (!repository.isGM()) return { error: "Forbidden" };
  if (!repository.isAuthority()) return { error: "IssuanceAuthority" };
  const batch = await records.get("batches", batchId);
  if (!batch) return { error: "MissingBatch" };
  let remaining = 0;
  for (const snapshot of groupQuotes(batch)) {
    const group = { id: batch.id, occurrence: pairKey(snapshot) };
    try {
      const delivery = await issueOnce(repository, invoices, snapshot, "batch", group);
      if (delivery.error) remaining++;
    } catch (error) {
      console.error(error);
      remaining++;
    }
  }
  return { batchId, remaining };
}

async function sendBatch(records, repository, invoices, details, additional, expected) {
  if (!repository.isGM()) return { error: "Forbidden" };
  if (!repository.isAuthority()) return { error: "IssuanceAuthority" };
  const batch = await createBatch(records, invoices, details, additional, expected);
  if (batch.error) return batch;
  try {
    return { ...batch, ...(await deliverBatch(records, repository, invoices, batch.batchId)) };
  } catch (error) {
    console.error(error);
    return { ...batch, error: "BatchDeliveryUnconfirmed" };
  }
}

export function createIssuanceService(records, repository, invoices) {
  return {
    async listSeries() {
      const series = await records.list("series");
      return series.map(({ id: seriesId, name, days, quote, trigger, recipients }) => ({
        id: seriesId,
        name,
        days,
        actorId: quote.actorId,
        recipientId: quote.recipientId,
        actorName: quote.actorName,
        recipientName: quote.recipientName,
        trigger,
        ...(recipients?.length > 1 && { recipients }),
      }));
    },
    listBatches: () => records.list("batches"),
    issueOccurrence: (seriesId, occurrence) =>
      issueOccurrence(records, repository, invoices, seriesId, occurrence),
    createSeries: (details, additional = [], expected) =>
      createSeries(records, invoices, details, additional, expected),
    sendBatch: (details, additional, expected) =>
      sendBatch(records, repository, invoices, details, additional, expected),
    deliverBatch: (batchId) => deliverBatch(records, repository, invoices, batchId),
  };
}
