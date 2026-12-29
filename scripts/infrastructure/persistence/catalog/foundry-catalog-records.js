import { catalogVersions, VERSION_FLAG } from "./catalog-versions.js";
import { MODULE_ID } from "../../../core/identity.js";
import { CATALOG_FLAG, catalogFolderRole } from "../../../journals/journal-records-core.js";
import { journalPlacement } from "../../../journals/journal-placement-core.js";
import {
  CATALOG_VERSION,
  INLINE_PLACE_LINKS_VERSION,
  INLINE_VARIATIONS_VERSION,
} from "../../../domains/catalog/catalog-core.js";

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

function saveCatalogDocument(
  document,
  { id: entryId, revisionNumber, ...entry },
  recordName,
  pairId,
  folder,
  restored,
) {
  const versions = catalogVersions(document, entry, restored);
  const stored = { ...entry, version: versionFor(entry) };
  const { ForcedReplacement } = foundry.data.operators;

  if (document)
    return document.update({
      ...journalPlacement(document.folder, catalogFolderRole(entry.kind), folder),
      [`flags.${MODULE_ID}.${VERSION_FLAG}`]: ForcedReplacement.create(versions),
      [`flags.${MODULE_ID}.${CATALOG_FLAG}`]: ForcedReplacement.create(stored),
    });

  return foundry.documents.JournalEntry.create(
    {
      ...(pairId && { _id: pairId }),
      name: recordName(),
      folder,
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      flags: { [MODULE_ID]: { [CATALOG_FLAG]: stored, [VERSION_FLAG]: versions } },
    },
    { keepId: Boolean(pairId) },
  );
}

export async function writeCatalogRecord(
  document,
  entry,
  recordName,
  pairId,
  folder,
  saved,
  restored,
) {
  if (pairId && !document && game.journal.has(pairId)) return "CatalogDuplicateRelation";
  try {
    const written = await saveCatalogDocument(
      document,
      entry,
      recordName,
      pairId,
      folder,
      restored,
    );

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
