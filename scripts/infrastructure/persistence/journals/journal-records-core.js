import { decodeNative } from "./native-core.js";
import {
  CATALOG_KINDS,
  CATALOG_VERSION,
  INLINE_PLACE_LINKS_VERSION,
  INLINE_VARIATIONS_VERSION,
} from "../../../domains/catalog/catalog-core.js";

export const CATALOG_FLAG = "catalogEntry";

export const INVOICE_FLAG = "invoice";

export const LOCK_FLAG = "paymentLock";

export const SERIES_FLAG = "invoiceSeries";

export const BATCH_FLAG = "invoiceBatch";

export function isSealed(record) {
  return typeof record?.payload === "string" && Array.isArray(record.wrapped);
}

const catalogFolders = {
  category: "categories",
  service: "services",
  place: "places",
  // Older catalogs still read standalone variations and links alongside inline data.
  variant: "services",
  attachment: "places",
  placeVariant: "places",
};

export function catalogFolderRole(kind) {
  return catalogFolders[kind];
}

export function storedCatalogEntry(stored) {
  if (stored == null) return null;
  try {
    const entry = typeof stored === "string" ? JSON.parse(stored) : structuredClone(stored);

    if (
      [1, CATALOG_VERSION, INLINE_VARIATIONS_VERSION, INLINE_PLACE_LINKS_VERSION].includes(
        entry?.version,
      ) &&
      CATALOG_KINDS.includes(entry.kind)
    )
      return entry;
  } catch {
    return null;
  }

  return null;
}

export const SHARED_FLAG = "sharedQuote";

export function journalFolderRole(flags) {
  if (isSealed(flags?.[SHARED_FLAG]?.manager)) return "history";

  const catalog = storedCatalogEntry(flags?.[CATALOG_FLAG]);

  if (catalog) return catalogFolderRole(catalog.kind);
  if (isSealed(flags?.[INVOICE_FLAG]) || decodeNative(INVOICE_FLAG, flags?.[INVOICE_FLAG]))
    return "history";
  if (isSealed(flags?.[SERIES_FLAG]) || decodeNative(SERIES_FLAG, flags?.[SERIES_FLAG]))
    return "series";
  if (isSealed(flags?.[BATCH_FLAG]) || decodeNative(BATCH_FLAG, flags?.[BATCH_FLAG]))
    return "batches";
  if (flags?.recipientList?.version === 1 && Array.isArray(flags.recipientList.pairs))
    return "recipients";
  if (isSealed(flags?.pendingRoll) || decodeNative("pendingRoll", flags?.pendingRoll))
    return "history";

  const lock = flags?.[LOCK_FLAG];

  if (typeof lock === "string" && /^[\w+/]{43}=$/.test(lock)) return "reservations";

  return null;
}
