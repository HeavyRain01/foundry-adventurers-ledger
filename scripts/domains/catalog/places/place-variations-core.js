export function linkedVariations(entries, { attachment, overrides }) {
  const inherited = entries.filter(
    (row) => row.kind === "variant" && row.serviceId === attachment.serviceId,
  );
  const excluded = new Set(overrides.filter((row) => row.excluded).map((row) => row.variantId));

  return [
    ...inherited.filter((row) => !excluded.has(row.id)),
    ...overrides.filter((row) => row.local).map((row) => localVariation(row, attachment)),
    ...inherited.filter((row) => excluded.has(row.id)),
  ];
}

export function localVariation(row, attachment) {
  return {
    id: row.variantId,
    serviceId: attachment.serviceId,
    name: row.name,
    image: row.image,
    local: true,
  };
}

export function uniqueVariation(entries, row, variantId, name) {
  const key = (label) => label.trim().normalize().toLowerCase();

  return !linkedVariations(entries, row).some(
    (variation) => variation.id !== variantId && key(variation.name) === key(name),
  );
}

export function toggleAvailability(row, variant) {
  const previous = row.overrides.find((record) => record.variantId === variant.id);

  if (!previous)
    row.overrides.push({ name: variant.name, variantId: variant.id, terms: {}, excluded: true });
  else if (!previous.excluded) previous.excluded = true;
  else if (previous.image || Object.keys(previous.terms).length) delete previous.excluded;
  else row.overrides = row.overrides.filter((record) => record !== previous);
}

export function copyVariation(row, variant) {
  const override = row.overrides.find((record) => record.variantId === variant.id);
  const terms = { ...variant.terms, ...override?.terms };
  const inherited = variant.terms?.inputs ?? [];
  const custom = override?.terms?.inputs ?? [];
  const fromVariant = inherited.filter(
    (input) =>
      ![...custom, ...(row.attachment.terms?.inputs ?? [])].some(
        (item) => item.name === input.name,
      ),
  );

  if (inherited.length || custom.length) terms.inputs = [...fromVariant, ...custom];

  return structuredClone({
    name: variant.name,
    image: override?.image || variant.image,
    terms,
  });
}
