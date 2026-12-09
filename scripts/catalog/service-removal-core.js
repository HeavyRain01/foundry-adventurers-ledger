export function serviceRemoval(entries, serviceId) {
  const service = entries.find((entry) => entry.kind === "service" && entry.id === serviceId);
  if (!service) return null;
  const related = entries.filter((entry) => entry.serviceId === serviceId);
  const variants = related.filter((entry) => entry.kind === "variant");
  const attachments = related.filter((entry) => entry.kind === "attachment");
  const variantIds = new Set(variants.map((entry) => entry.id));
  const knownVariants = new Set(
    entries.filter(({ kind }) => kind === "variant").map((entry) => entry.id),
  );
  const attachmentIds = new Set(attachments.map((entry) => entry.id));
  const overrides = entries.filter(
    (entry) => entry.kind === "placeVariant" && attachmentIds.has(entry.attachmentId),
  );
  if (
    entries.some(
      (entry) =>
        entry.kind === "placeVariant" &&
        knownVariants.has(entry.variantId) &&
        variantIds.has(entry.variantId) !== attachmentIds.has(entry.attachmentId),
    )
  )
    return null;
  return { service, variants, attachments, overrides };
}

export function removalRecords({ service, variants, attachments, overrides }) {
  return [service, ...variants, ...attachments, ...overrides];
}
