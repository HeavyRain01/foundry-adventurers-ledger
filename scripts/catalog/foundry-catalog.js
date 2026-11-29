import { MODULE_ID } from "../core/identity.js";
import { configuredCurrencies } from "../invoices/currency-setting.js";
import { tenderKey } from "../invoices/tender-core.js";
import { invoiceJournalFolder, isGmJournal } from "../journals/foundry-journals.js";
import {
  CATALOG_FLAG,
  catalogFolderRole,
  storedCatalogEntry,
} from "../journals/journal-records-core.js";
import { CATALOG_VERSION, catalogRelations, relatedPair } from "./catalog-core.js";

function readEntry(document) {
  const entry = storedCatalogEntry(document.getFlag(MODULE_ID, CATALOG_FLAG));
  if (
    !entry ||
    !isGmJournal(document) ||
    document.ownership.default !== CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE
  )
    return null;
  return { ...entry, id: document.id };
}

function list() {
  return game.user.isGM ? game.journal.contents.map(readEntry).filter(Boolean) : [];
}

export function catalogTenders() {
  return new Map(configuredCurrencies().map((tender) => [tenderKey(tender), tender]));
}

async function pairDocumentId(pair) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(pair)),
  );
  return Array.from(new Uint8Array(hash, 0, 8), (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

function saveDocument(document, { id: entryId, ...entry }, recordName, pairId, folder) {
  const serialized = JSON.stringify({ ...entry, version: CATALOG_VERSION });
  if (document)
    return document.update({ folder, [`flags.${MODULE_ID}.${CATALOG_FLAG}`]: serialized });
  return foundry.documents.JournalEntry.create(
    {
      ...(pairId && { _id: pairId }),
      name: recordName(),
      folder,
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      flags: { [MODULE_ID]: { [CATALOG_FLAG]: serialized } },
    },
    { keepId: Boolean(pairId) },
  );
}

async function save(entry, previous, recordName) {
  if (!game.user.isGM) return "Forbidden";
  const folder = await invoiceJournalFolder(catalogFolderRole(entry.kind));
  const pair = relatedPair(entry);
  const pairId = pair ? await pairDocumentId(pair) : null;
  const document = previous && game.journal.get(previous.id);
  if (previous && (!document || JSON.stringify(readEntry(document)) !== JSON.stringify(previous)))
    return "CatalogEditChanged";
  if (!catalogRelations(list(), entry)) return "CatalogInvalidRelation";
  if (pairId && !document && game.journal.has(pairId)) return "CatalogDuplicateRelation";
  try {
    if (await saveDocument(document, entry, recordName, pairId, folder)) return null;
  } catch (error) {
    if (pairId && !document && game.journal.has(pairId)) return "CatalogDuplicateRelation";
    throw error;
  }
  return "CatalogEditChanged";
}

export function catalogJournals() {
  return game.journal.filter(
    (journal) => !Object.hasOwn(journal.flags, MODULE_ID) && journal.visible,
  );
}

export function openPlaceJournal(journalId) {
  const journal = catalogJournals().find((entry) => entry.id === journalId);
  return journal?.sheet.render({ force: true });
}

async function roll(tableId) {
  const table = game.tables.get(tableId);
  if (!game.user.isGM || !table?.visible) return null;
  try {
    const { results } = await table.roll({ normalize: false });
    return results
      .map((tableResult) => {
        if (tableResult.type !== "text") return tableResult.name;
        const html = new DOMParser().parseFromString(tableResult.description ?? "", "text/html");
        return html.body.textContent.trim() || tableResult.name;
      })
      .filter(Boolean)
      .join("\n");
  } catch {
    return null;
  }
}

export function createFoundryCatalog(recordName) {
  return {
    list,
    save: (entry, previous) => save(entry, previous, recordName),
    roll,
    tenders: () =>
      new Map(Array.from(catalogTenders(), ([key, tender]) => [key, JSON.stringify(tender)])),
  };
}
