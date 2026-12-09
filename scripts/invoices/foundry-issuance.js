import { LOCALE_PREFIX, MODULE_ID } from "../core/identity.js";
import { invoiceJournalFolder } from "../journals/foundry-journals.js";
import { BATCH_FLAG, SERIES_FLAG } from "../journals/journal-records-core.js";
import { ISSUANCE_VERSION } from "./issuance-core.js";
import { publicKeys } from "./invoice-vault.js";
import { fetchWorldDocuments } from "./payment-lock.js";

const records = {
  series: { flag: SERIES_FLAG, title: "SeriesRecord" },
  batches: { flag: BATCH_FLAG, title: "BatchRecord" },
};

function reader(vault) {
  return async (role, document) => {
    const record = await vault.readGM(document, records[role].flag);
    return [1, ISSUANCE_VERSION].includes(record?.version) ? { ...record, id: document.id } : null;
  };
}

async function createRecord(vault, role, record) {
  const { flag, title } = records[role];
  return foundry.documents.JournalEntry.create({
    name: game.i18n.localize(`${LOCALE_PREFIX}.${title}`),
    folder: await invoiceJournalFolder(role),
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
    flags: { [MODULE_ID]: { [flag]: await vault.encodeGM(record) } },
  });
}

async function updateRecord(vault, role, { id: documentId, ...record }) {
  const document = game.journal.get(documentId);
  return document?.setFlag(MODULE_ID, records[role].flag, await vault.encodeGM(record));
}

export function issuanceRecords(vault) {
  const read = reader(vault);
  return {
    pinOccurrence,
    async list(role) {
      if (!game.user.isGM) return [];
      const entries = await Promise.all(
        game.journal.contents.map((document) => read(role, document)),
      );
      return entries.filter(Boolean).reverse();
    },
    async get(role, documentId) {
      const { JournalEntry } = foundry.documents;
      const documents = await fetchWorldDocuments(JournalEntry, { _id: documentId });
      return read(
        role,
        documents.find((document) => document.id === documentId),
      );
    },
    create: (role, record) => createRecord(vault, role, record),
    linkSeries: (series, trigger) => updateRecord(vault, "series", { ...series, trigger }),
    reseal: (role, record) => updateRecord(vault, role, record),
  };
}

async function pinOccurrence(series, occurrence) {
  const bytes = new TextEncoder().encode(occurrence);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const key =
    "occurrences." + Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const [document] = await fetchWorldDocuments(foundry.documents.JournalEntry, { _id: series.id });
  const pinned = document.getFlag(MODULE_ID, key);
  if (Number.isSafeInteger(pinned)) return pinned;
  const number = series.revisions?.at(-1)?.number ?? 1;
  if (!(await document.setFlag(MODULE_ID, key, number)))
    throw Error("Could not pin schedule version.");
  return number;
}

export async function shareIssuanceRecords(recordsAdapter, repository, users, reportError) {
  const required = users.filter((user) => user.isGM).flatMap(publicKeys);
  if (!required.length) return;
  const needsKeys = (record) => required.some(([keyId]) => !record.keyIds.includes(keyId));
  for (const role of Object.keys(records)) {
    for (const record of await recordsAdapter.list(role)) {
      if (!needsKeys(record)) continue;
      await repository
        .withIssuanceLock(`${role}:${record.id}`, async () => {
          const latest = await recordsAdapter.get(role, record.id);
          if (latest && needsKeys(latest) && repository.isAuthority())
            await recordsAdapter.reseal(role, latest);
        })
        .catch(reportError);
    }
  }
}
