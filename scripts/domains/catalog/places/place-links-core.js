import { uniqueVariation } from "./place-variations-core.js";
import { catalogRelations } from "../catalog-core.js";

export function placeLinks(entries, placeId) {
  if (!placeId) return [];

  return entries
    .filter((entry) => entry.kind === "attachment" && entry.placeId === placeId)
    .map((attachment) => ({
      attachment,
      overrides: entries.filter(
        (entry) => entry.kind === "placeVariant" && entry.attachmentId === attachment.id,
      ),
    }));
}

export function inlinePlaceRecords(place, entries) {
  return place.links.flatMap(({ attachment, overrides }) => {
    const link = { ...attachment, kind: "attachment", placeId: place.id };

    if (!catalogRelations(entries, link)) return [];

    return [
      link,
      ...overrides
        .map((override) => ({ ...override, kind: "placeVariant", attachmentId: link.id }))
        .filter((override) => catalogRelations([...entries, link], override)),
    ];
  });
}

export function validPlaceLinks(entries, original, next) {
  const serviceIds = new Set();

  for (const { attachment, overrides } of next) {
    const { serviceId } = attachment;
    const service = entries.find((entry) => entry.kind === "service" && entry.id === serviceId);
    const alreadyLinked = original.some((row) => row.attachment.serviceId === serviceId);

    if (!service || (service.archived && !alreadyLinked) || serviceIds.has(serviceId)) return false;
    serviceIds.add(serviceId);
    if (!validOverrides(entries, attachment, overrides)) return false;
  }

  return true;
}

function validOverrides(entries, attachment, overrides) {
  const { serviceId } = attachment;
  const variants = new Set();

  for (const { variantId, local, name, excluded } of overrides) {
    if (!variantId || variants.has(variantId)) return false;
    variants.add(variantId);
    if (local) {
      if (
        excluded ||
        !name?.trim() ||
        name.length > 100 ||
        entries.some((entry) => entry.id === variantId)
      )
        return false;
      if (!uniqueVariation(entries, { attachment, overrides }, variantId, name)) return false;
      continue;
    }
    if (
      !entries.some(
        (row) => row.kind === "variant" && row.id === variantId && row.serviceId === serviceId,
      )
    )
      return false;
  }

  return true;
}

export function replacePlaceLink(links, entry, previous) {
  if (entry.kind === "attachment") {
    return previous
      ? links.map((row) =>
          row.attachment.id === previous.id
            ? { ...row, attachment: { ...entry, id: previous.id } }
            : row,
        )
      : [...links, { attachment: entry, overrides: [] }];
  }

  return links.map((row) => {
    if (row.attachment.id !== entry.attachmentId) return row;

    const overrides = previous
      ? row.overrides.map((override) =>
          override.id === previous.id ? { ...entry, id: previous.id } : override,
        )
      : [...row.overrides, entry];

    return { ...row, overrides };
  });
}
