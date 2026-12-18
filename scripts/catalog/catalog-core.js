import { localVariation } from "./place-variations-core.js";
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

export function singleCategory(entry) {
  if (entry.kind !== "service" || !Object.hasOwn(entry, "categoryIds")) return entry;
  const next = { ...entry, categoryId: categoryIds(entry)[0] ?? "" };
  delete next.categoryIds;
  return next;
}

export function categoryIds(entry) {
  const categoryId = entry.categoryId || entry.categoryIds?.find(Boolean);
  return categoryId ? [categoryId] : [];
}

function named(catalog, kind, entryId) {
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

export function catalogSelection(catalog, { serviceId, attachmentId, variantId }) {
  const service = named(catalog, "service", serviceId);
  if (!service || service.archived) return null;
  let variant = variantId ? named(catalog, "variant", variantId) : null;
  const attachment = attachmentId ? named(catalog, "attachment", attachmentId) : null;

  if (attachmentId && attachment?.serviceId !== serviceId) return null;
  const place = attachment && named(catalog, "place", attachment.placeId);
  if (attachment && !place) return null;
  const placeVariant =
    attachment &&
    variantId &&
    catalog.find(
      (record) =>
        record.kind === "placeVariant" &&
        record.attachmentId === attachment.id &&
        record.variantId === variantId,
    );
  if (placeVariant?.excluded) return null;
  if (placeVariant?.local) variant = localVariation(placeVariant, attachment);
  if (variantId && variant?.serviceId !== serviceId) return null;
  return { service, place, attachment, variant, placeVariant };
}

export function catalogStamp(selection) {
  return JSON.stringify(Object.values(selection));
}

function rewardInputVisibility(rewards = []) {
  const hidden = new Set();
  for (const line of rewards) {
    if (!line.secret) continue;
    if (line.itemInput) hidden.add(line.itemInput);
    if (line.parameter) hidden.add(line.parameter);
    for (const token of line.expression?.match(/@[a-zA-Z][a-zA-Z0-9_]*/g) ?? [])
      hidden.add(token.slice(1));
  }
  return hidden.size ? { secretInputs: [...hidden] } : {};
}

const reference = (entry) => ({
  id: entry.id,
  name: entry.name,
  ...(entry.image && { image: entry.image }),
  ...(entry.color && { color: entry.color }),
});

export function catalogSnapshot(
  { service, place, attachment, variant, placeVariant },
  inputs,
  source,
  catalog = [],
  rewards,
) {
  return {
    service: reference({ ...service, image: attachment?.image || service.image }),
    categories: categoryIds(service).flatMap((categoryId) => {
      const category = named(catalog, "category", categoryId);
      return category ? [reference(category)] : [];
    }),
    place: place
      ? { ...reference(place), ...(place.journalId && { journalId: place.journalId }) }
      : null,
    attachmentId: attachment?.id ?? null,
    variant: variant
      ? reference({ ...variant, image: placeVariant?.image || variant.image })
      : null,
    placeVariantId: placeVariant?.id ?? null,
    inputs,
    ...rewardInputVisibility(rewards),
    source,
  };
}

export function relatedPair(entry) {
  if (entry.kind === "attachment") return [entry.kind, entry.serviceId, entry.placeId];
  if (entry.kind === "placeVariant") return [entry.kind, entry.attachmentId, entry.variantId];
  return null;
}
