import { serviceVariations } from "./catalog-records-core.js";
import { placeLinks } from "./places/place-links-core.js";

function variationRemoval(entries, entry) {
  const owner = entries.find(({ id: serviceId }) => serviceId === entry.serviceId);

  if (!owner) return null;

  const original = serviceVariations(entries, owner.id);
  const overrides = entries.filter(({ variantId }) => variantId === entry.id);

  return {
    entry,
    owner,
    overrides,
    draft: { original, next: original.filter(({ id: variationId }) => variationId !== entry.id) },
  };
}

function linkRemoval(entries, entry) {
  const attachment =
    entry.kind === "attachment"
      ? entry
      : entries.find(({ id: attachmentId }) => attachmentId === entry.attachmentId);
  const owner = entries.find(({ id: placeId }) => placeId === attachment?.placeId);

  if (!owner) return null;

  const original = placeLinks(entries, owner.id);
  const next =
    entry === attachment
      ? original.filter((row) => row.attachment.id !== entry.id)
      : original.map((row) =>
          row.attachment.id === attachment.id
            ? {
                ...row,
                overrides: row.overrides.filter(({ id: overrideId }) => overrideId !== entry.id),
              }
            : row,
        );

  return { entry, owner, draft: { original, next } };
}

export function relatedRemoval(entries, entryId) {
  const entry = entries.find(({ id: recordId }) => recordId === entryId);

  if (entry?.kind === "variant") return variationRemoval(entries, entry);
  if (entry?.kind === "attachment" || entry?.kind === "placeVariant")
    return linkRemoval(entries, entry);

  return null;
}
