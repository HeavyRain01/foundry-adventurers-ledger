import { catalogSelection } from "../../transactions/quotes/catalog-selection-core.js";
import { effectiveInputs } from "../services/input-overrides-core.js";
import { resolveServiceTerms } from "../services/service-terms-core.js";

export function placeDetailRoute(entry) {
  return entry.kind === "placeVariant"
    ? placeVariationRoute(entry.attachmentId, entry.variantId)
    : entry.id;
}

export function placeVariationRoute(attachmentId, variantId) {
  return "place-variation/" + attachmentId + "/" + variantId;
}

export function placeDetailEntry(entries, entryId) {
  const saved = entries.find((entry) => entry.id === entryId);

  if (saved?.excluded) return;
  if (saved || !entryId?.startsWith("place-variation/")) return saved;

  const [, attachmentId, variantId] = entryId.split("/");
  const link = entries.find((row) => row.kind === "attachment" && row.id === attachmentId);
  const local = entries.find(
    (row) => row.attachmentId === attachmentId && row.variantId === variantId,
  );

  if (local?.excluded) return;
  if (link && local?.local) return local;

  const variant = entries.find((row) => row.kind === "variant" && row.id === variantId);

  if (!link || !variant || link.serviceId !== variant.serviceId) return;

  return (
    local ?? {
      kind: "placeVariant",
      id: entryId,
      name: variant.name,
      attachmentId,
      variantId,
      inheritedOnly: true,
    }
  );
}

export function localServiceProfile(record, entries) {
  const attachment =
    record.kind === "attachment" ? record : entries.find((row) => row.id === record.attachmentId);

  if (!attachment || !["attachment", "placeVariant"].includes(record.kind)) return;

  const selection = catalogSelection(entries, {
    serviceId: attachment.serviceId,
    attachmentId: attachment.id,
    variantId: record.variantId,
  });

  if (!selection) return;

  const { service, variant, placeVariant } = selection;

  return {
    ...service,
    name: variant?.name ?? service.name,
    image: placeVariant?.image || variant?.image || attachment.image || service.image,
    parameters: effectiveInputs(selection),
    terms: resolveServiceTerms(service.terms, {
      placeTerms: attachment.terms,
      variantTerms: variant?.terms,
      placeVariantTerms: placeVariant?.terms,
    }),
  };
}
