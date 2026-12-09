import { MODULE_ID } from "../core/identity.js";
import { CATALOG_FLAG } from "../journals/journal-records-core.js";
import {
  CATALOG_VERSION,
  INLINE_PLACE_LINKS_VERSION,
  INLINE_VARIATIONS_VERSION,
} from "./catalog-core.js";

export async function pairDocumentId(pair) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(pair)),
  );
  return Array.from(new Uint8Array(hash, 0, 8), (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

function versionFor(entry) {
  if (entry.links) return INLINE_PLACE_LINKS_VERSION;
  return entry.variations ? INLINE_VARIATIONS_VERSION : CATALOG_VERSION;
}

export function saveCatalogDocument(
  document,
  { id: entryId, ...entry },
  recordName,
  pairId,
  folder,
) {
  const serialized = JSON.stringify({ ...entry, version: versionFor(entry) });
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

export async function writeCatalogRecord(document, entry, recordName, pairId, folder, saved) {
  if (pairId && !document && game.journal.has(pairId)) return "CatalogDuplicateRelation";
  try {
    const written = await saveCatalogDocument(document, entry, recordName, pairId, folder);
    if (written) {
      saved?.(written.id);
      return null;
    }
  } catch (error) {
    if (pairId && !document && game.journal.has(pairId)) return "CatalogDuplicateRelation";
    throw error;
  }
  return "CatalogEditChanged";
}
