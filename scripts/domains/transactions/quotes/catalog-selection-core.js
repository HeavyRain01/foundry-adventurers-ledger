import { categoryIds } from "../../catalog/categories/categories-core.js";
import { localVariation } from "../../catalog/places/place-variations-core.js";
import { named } from "../../catalog/catalog-core.js";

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
  ...(entry.journalId && { journalId: entry.journalId }),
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
    place: place ? reference(place) : null,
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
