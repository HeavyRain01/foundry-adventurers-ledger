import { inlinePlaceRecords } from "./places/place-links-core.js";

// Services with inline edits own their complete variation list. Standalone
// records still supply variations for services that have not been migrated.
export function catalogRecords(records) {
  const services = new Map(
    records.filter(({ kind }) => kind === "service").map((entry) => [entry.id, entry]),
  );
  const variants = records.filter(
    (entry) =>
      entry.kind === "variant" &&
      services.has(entry.serviceId) &&
      !services.get(entry.serviceId).variations,
  );

  for (const service of services.values())
    for (const variation of service.variations ?? [])
      variants.push({ ...variation, kind: "variant", serviceId: service.id });

  const variantIds = new Set(variants.map(({ id: variationId }) => variationId));
  const places = records.filter((entry) => entry.kind === "place" && Array.isArray(entry.links));
  const placeIds = new Set(places.map(({ id: placeId }) => placeId));
  const replaced = new Set(
    records
      .filter((entry) => entry.kind === "attachment" && placeIds.has(entry.placeId))
      .map(({ id: attachmentId }) => attachmentId),
  );
  const standalone = records.filter((entry) => {
    if (entry.kind === "variant") return false;
    if (entry.kind === "attachment") return !replaced.has(entry.id);
    if (entry.kind === "placeVariant")
      return !replaced.has(entry.attachmentId) && variantIds.has(entry.variantId);

    return true;
  });

  return withPlaceRecords([...standalone, ...variants], places);
}

function withPlaceRecords(entries, places) {
  const records = [...entries, ...places.flatMap((place) => inlinePlaceRecords(place, entries))];

  return records.flatMap(withoutLocalAdjustments);
}

// Ignore obsolete per-link percentages without modifying stored records on read.
function withoutLocalAdjustments(record) {
  if (!record.adjustments || !["attachment", "placeVariant"].includes(record.kind)) return record;

  const current = { ...record };

  delete current.adjustments;
  if (
    current.kind === "placeVariant" &&
    !current.local &&
    !current.excluded &&
    !current.image &&
    !Object.keys(current.terms ?? {}).length
  )
    return [];

  return current;
}

export function serviceVariations(entries, serviceId) {
  return entries.filter((entry) => entry.kind === "variant" && entry.serviceId === serviceId);
}

export function placeRemoval(entries, placeId) {
  const place = entries.find((entry) => entry.kind === "place" && entry.id === placeId);

  if (!place) return null;

  const attachments = entries.filter(
    (entry) => entry.kind === "attachment" && entry.placeId === placeId,
  );
  const attachmentIds = new Set(attachments.map(({ id: attachmentId }) => attachmentId));
  const overrides = entries.filter(
    (entry) => entry.kind === "placeVariant" && attachmentIds.has(entry.attachmentId),
  );

  return { place, attachments, overrides };
}
