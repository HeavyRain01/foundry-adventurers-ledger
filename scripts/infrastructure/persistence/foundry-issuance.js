import { SERIES } from "../../domains/scheduling/series-summary.js";
import { isNative } from "../../journals/native-core.js";
import { needsMigration } from "../../journals/migration.js";
import { LOCALE_PREFIX, MODULE_ID } from "../../core/identity.js";
import { invoiceJournalFolder } from "../../journals/foundry-journals.js";
import { BATCH_FLAG, SERIES_FLAG } from "../../journals/journal-records-core.js";
import {
  BATCH_RECORDS,
  ISSUANCE_VERSION,
} from "../../domains/transactions/issuance/issuance-core.js";
import { fetchWorldDocuments } from "./payment-lock.js";

const records = {
  [SERIES]: { flag: SERIES_FLAG, title: "SeriesRecord" },
  [BATCH_RECORDS]: { flag: BATCH_FLAG, title: "BatchRecord" },
};

function reader(vault) {
  return async (role, document) => {
    const record = await vault.readGM(document, records[role].flag);

    return [1, ISSUANCE_VERSION].includes(record?.version) ? { ...record, id: document.id } : null;
  };
}

async function createRecord(vault, role, record) {
  if (needsMigration()) throw Error("Migrate Ledger records before issuing new groups.");

  const { flag, title } = records[role];

  return foundry.documents.JournalEntry.create({
    name: record.name || game.i18n.localize(`${LOCALE_PREFIX}.${title}`),
    folder: await invoiceJournalFolder(role),
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
    flags: { [MODULE_ID]: { [flag]: await vault.encodeGM(record, flag) } },
  });
}

async function updateRecord(vault, role, { id: documentId, ...record }) {
  const document = game.journal.get(documentId);
  const { flag } = records[role];

  if (!document) return;
  if (needsMigration() || !isNative(flag, document.getFlag(MODULE_ID, flag)))
    throw Error("Migrate this Ledger record first.");

  return document.update({
    name: record.name || document.name,
    [`flags.${MODULE_ID}.${flag}`]: foundry.data.operators.ForcedReplacement.create(
      await vault.encodeGM(record, flag),
    ),
  });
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
    linkSeries: (series, trigger) => updateRecord(vault, SERIES, { ...series, trigger }),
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
