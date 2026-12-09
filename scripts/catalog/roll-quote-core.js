import { resolveQuoteSelections } from "./catalog-terms-core.js";

export function prepareRollTerms(terms, parameters, inputs, tenders) {
  const formulas = parameters.filter((input) => input.type === "inlineRoll");
  if (!formulas.length) return resolveQuoteSelections(terms, inputs, tenders);
  const names = new Set(formulas.map((input) => input.name));
  const charges = [];
  const price = [];
  for (const line of terms.price ?? []) {
    if (!names.has(line.parameter)) {
      price.push(line);
      continue;
    }
    const tender = tenders.get(line.tender);
    if (!tender) return { error: "CatalogTenderUnavailable" };
    charges.push({ name: line.parameter, tenderId: tender.id ?? tender });
  }
  const resolved = resolveQuoteSelections({ ...terms, price }, inputs, tenders);
  return { ...resolved, rollPlan: { formulas, charges } };
}
