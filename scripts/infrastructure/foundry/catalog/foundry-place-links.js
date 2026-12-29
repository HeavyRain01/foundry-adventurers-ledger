import { relatedPair } from "../../../domains/catalog/catalog-core.js";
import {
  placeLinks,
  replacePlaceLink,
  validPlaceLinks,
} from "../../../domains/catalog/places/place-links-core.js";

export function placeLinkUpdate(entries, place, { original, next }) {
  if (JSON.stringify(placeLinks(entries, place?.id)) !== JSON.stringify(original))
    return { error: "CatalogEditChanged" };
  if (!validPlaceLinks(entries, original, next)) return { error: "CatalogInvalidRelation" };

  return {
    links: next.map(({ attachment, overrides }) => {
      const { id: linkId = foundry.utils.randomID(), name, serviceId, terms, image } = attachment;

      return {
        attachment: {
          id: linkId,
          name,
          serviceId,
          terms,
          ...(image && { image }),
        },
        overrides: overrides.map(storedOverride),
      };
    }),
  };
}

function storedOverride({
  id: overrideId = foundry.utils.randomID(),
  name,
  variantId,
  image,
  local,
  excluded,
  terms,
}) {
  return {
    id: overrideId,
    name,
    variantId,
    terms,
    ...(local && { local: true }),
    ...(excluded && { excluded: true }),
    ...(image && { image }),
  };
}

export function saveInlinePlaceRelation(entries, entry, previous, write) {
  const attachment = entries.find(
    (record) => record.kind === "attachment" && record.id === entry.attachmentId,
  );
  const placeId = entry.placeId ?? attachment?.placeId;
  const place = entries.find((record) => record.kind === "place" && record.id === placeId);

  if (!place?.links) return undefined;

  const original = placeLinks(entries, place.id);
  const relations = original.flatMap((row) => [row.attachment, ...row.overrides]);

  if (previous && !relations.some((record) => JSON.stringify(record) === JSON.stringify(previous)))
    return "CatalogEditChanged";

  const pair = JSON.stringify(relatedPair(entry));

  if (!previous && relations.some((record) => JSON.stringify(relatedPair(record)) === pair))
    return "CatalogDuplicateRelation";

  const next = replacePlaceLink(original, entry, previous);

  return write(place, { original, next });
}
