import { pairKey } from "./issuance-core.js";

const DELIVERY_ID_BYTES = 10;
const DOCUMENT_ID_LENGTH = 16;

async function documentId(groupType, groupId, occurrence) {
  const input = new TextEncoder().encode(JSON.stringify([groupType, groupId, occurrence]));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", input)).slice(
    0,
    DELIVERY_ID_BYTES,
  );
  const number = BigInt(
    `0x${Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("")}`,
  );

  return number.toString(36).padStart(DOCUMENT_ID_LENGTH, "0");
}

async function existing(repository, invoiceId, groupType, group, snapshot) {
  const document = await repository.freshDocument(invoiceId);

  if (!document) return null;

  const issued = await repository.read(document);
  const invoice = issued ?? (await repository.rolls?.readHold(document));
  const association = invoice?.snapshot[groupType];

  if (
    association?.id !== group.id ||
    association?.occurrence !== group.occurrence ||
    pairKey(invoice.snapshot) !== pairKey(snapshot)
  )
    throw Error("The scheduled invoice document ID is already occupied.");

  return { invoiceId, created: false, ...(!issued && { held: true }) };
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

    if (saved?.error) return saved;
    if (saved) return { invoiceId: saved.id, created: true, ...(saved.held && { held: true }) };
  } catch (error) {
    const confirmed = await lookup();

    if (confirmed) return confirmed;
    throw error;
  }

  const confirmed = await lookup();

  if (confirmed) return confirmed;
  throw Error("Could not save the scheduled invoice.");
}

export async function issueOnce(
  repository,
  invoices,
  snapshot,
  groupType,
  group,
  key = group.occurrence,
) {
  const invoiceId = await documentId(groupType, group.id, key);
  let outcome = { error: "IssuanceAuthority" };

  await repository.withIssuanceLock(`issuance:${invoiceId}`, async () => {
    outcome = await issueLocked(repository, invoices, snapshot, groupType, group, invoiceId);
  });

  return outcome;
}
