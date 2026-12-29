import {
  acceptsResponse,
  INVOICE_VERSION,
} from "../../../domains/transactions/invoices/invoice-core.js";
import {
  ISSUANCE_VERSION,
  groupQuotes,
} from "../../../domains/transactions/issuance/issuance-core.js";

export const journalTypes = ["invoice", "invoiceSeries", "invoiceBatch", "pendingRoll"];

const identifier = (documentId) =>
  typeof documentId === "string" && /^[a-zA-Z0-9]{16}$/.test(documentId);
const amount = (quantity) => Number.isFinite(quantity) && quantity >= 0;

function validSnapshot(snapshot) {
  if (
    !Number.isInteger(snapshot?.version) ||
    snapshot.version < 1 ||
    snapshot.version > INVOICE_VERSION
  )
    return false;
  if (!identifier(snapshot.actorId) || !identifier(snapshot.recipientId)) return false;

  const lines = snapshot.version === 1 ? [snapshot.price] : snapshot.lines;

  return (
    Array.isArray(lines) &&
    lines.every((line) => amount(line?.amount)) &&
    (snapshot.rewards == null ||
      (Array.isArray(snapshot.rewards) &&
        snapshot.rewards.every((line) => amount(line?.amount)))) &&
    [snapshot.batch, snapshot.series].every(
      (link) => link == null || (typeof link.id === "string" && link.id.length > 0),
    ) &&
    (snapshot.description == null || typeof snapshot.description === "string") &&
    (snapshot.title == null || typeof snapshot.title === "string") &&
    (snapshot.image == null || typeof snapshot.image === "string")
  );
}

function validInvoice(record) {
  if (!validSnapshot(record.snapshot)) return false;
  if (
    !acceptsResponse(record) &&
    !["processing", "paid", "denied", "ineligible"].includes(record.status)
  )
    return false;

  return validHistory(record);
}

function validAmounts(amounts, snapshot) {
  if (Array.isArray(amounts)) return amounts.every(amount);

  return (
    amounts?.version === 1 &&
    !!snapshot?.exchange?.coins?.length &&
    Array.isArray(amounts.units) &&
    amounts.units.length > 0 &&
    amounts.units.every(amount)
  );
}

function validHistory({ history, contributions, payment, snapshot }) {
  if (
    history &&
    (history.version !== 1 ||
      !Array.isArray(history.events) ||
      !history.events.every(
        (event) => typeof event?.type === "string" && Number.isFinite(event.timestamp),
      ))
  )
    return false;
  if (
    contributions &&
    (!Array.isArray(contributions) ||
      !contributions.every((row) => validAmounts(row?.amounts, snapshot)))
  )
    return false;

  return (
    !payment ||
    (Array.isArray(payment.steps) &&
      Number.isInteger(payment.confirmed) &&
      payment.confirmed >= 0 &&
      payment.confirmed <= payment.steps.length)
  );
}

function valid(type, record) {
  if (!record || typeof record !== "object") return false;
  if (type === "invoice") return validInvoice(record);
  if (type === "pendingRoll")
    return (
      validSnapshot(record.snapshot) &&
      record.rolls &&
      typeof record.rolls === "object" &&
      Object.values(record.rolls).every((roll) => roll === null || Number.isFinite(roll))
    );
  if (
    !["invoiceSeries", "invoiceBatch"].includes(type) ||
    ![1, ISSUANCE_VERSION].includes(record.version)
  )
    return false;
  if (record.recipients && !Array.isArray(record.recipients)) return false;

  const quotes = groupQuotes(record);

  return Array.isArray(quotes) && quotes.length > 0 && quotes.every(validSnapshot);
}

export function isNative(type, stored) {
  return stored?.version === 1 && stored.type === type && !!stored.record;
}

export function encodeNative(type, { id: documentId, keyIds, ...record }) {
  if (!valid(type, record)) throw Error("Invalid Ledger Journal record: " + type);

  return { version: 1, type, record: structuredClone(record) };
}

export function decodeNative(type, stored) {
  try {
    const envelope = typeof stored === "string" ? JSON.parse(stored) : stored;

    return isNative(type, envelope) && valid(type, envelope.record)
      ? structuredClone(envelope.record)
      : null;
  } catch {
    return null;
  }
}
