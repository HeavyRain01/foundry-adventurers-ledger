import { categoryIds } from "./categories/categories-core.js";

export const CATALOG_VERSION = 2;

export const INLINE_VARIATIONS_VERSION = 3;

export const INLINE_PLACE_LINKS_VERSION = 4;

export const CATALOG_KINDS = [
  "category",
  "place",
  "service",
  "variant",
  "attachment",
  "placeVariant",
];

export const PARAMETER_NAME = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;

export function named(catalog, kind, entryId) {
  return catalog.find((record) => record.kind === kind && record.id === entryId);
}

export function catalogRelations(catalog, entry) {
  if (entry.kind === "service")
    return categoryIds(entry).every((categoryId) => named(catalog, "category", categoryId));
  if (entry.kind === "variant") return named(catalog, "service", entry.serviceId);
  if (entry.kind === "attachment")
    return named(catalog, "service", entry.serviceId) && named(catalog, "place", entry.placeId);
  if (entry.kind !== "placeVariant") return true;

  const attachment = named(catalog, "attachment", entry.attachmentId);

  if (entry.local)
    return (
      attachment &&
      entry.variantId &&
      !entry.excluded &&
      !named(catalog, "variant", entry.variantId)
    );

  const variant = named(catalog, "variant", entry.variantId);

  return attachment && variant && attachment.serviceId === variant.serviceId;
}

export function relatedPair(entry) {
  if (entry.kind === "attachment") return [entry.kind, entry.serviceId, entry.placeId];
  if (entry.kind === "placeVariant") return [entry.kind, entry.attachmentId, entry.variantId];

  return null;
}
