export function resolveServiceTerms(
  baseTerms,
  { placeTerms, variantTerms, placeVariantTerms } = {},
) {
  const layers = [baseTerms, placeTerms, variantTerms, placeVariantTerms];
  const extraCurrencies = [...new Set(layers.flatMap((terms) => terms?.extraCurrencies ?? []))];

  return structuredClone({
    ...baseTerms,
    ...placeTerms,
    ...variantTerms,
    ...placeVariantTerms,
    ...(extraCurrencies.length && { extraCurrencies }),
  });
}
