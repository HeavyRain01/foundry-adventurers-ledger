export function resolveServiceTerms(
  baseTerms,
  { placeTerms, variantTerms, placeVariantTerms } = {},
) {
  return structuredClone({ ...baseTerms, ...placeTerms, ...variantTerms, ...placeVariantTerms });
}
