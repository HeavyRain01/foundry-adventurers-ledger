import { catalogSelection, catalogSnapshot, catalogStamp } from "./catalog-core.js";
import {
  interpolateDescription,
  resolveInputs,
  resolveQuoteSelections,
} from "./catalog-terms-core.js";
import { resolveServiceTerms } from "./service-terms-core.js";

function selectedTerms(selection) {
  return resolveServiceTerms(selection.service.terms, {
    placeTerms: selection.attachment?.terms,
    variantTerms: selection.variant?.terms,
    placeVariantTerms: selection.placeVariant?.terms,
  });
}

async function prepare(catalog, invoices, fields, values) {
  const entries = catalog.list();
  const selection = catalogSelection(entries, fields);
  if (!selection) return { error: "CatalogUnavailable" };
  const terms = selectedTerms(selection);
  const inputs = resolveInputs(selection.service.parameters, values);
  if (!inputs) return { error: "CatalogInvalidInputs" };
  const quote = resolveQuoteSelections(terms, inputs, catalog.tenders());
  if (quote.error) return quote;
  const { source } = terms;
  const generated = source.type === "table" ? await catalog.roll(source.tableId) : source.text;
  if (!generated) return { error: "CatalogTableUnavailable" };
  const description = interpolateDescription(generated, inputs, source.format);
  if (!description) return { error: "CatalogInvalidDescription" };
  const details = {
    ...fields,
    description,
    descriptionFormat: source.format,
    selections: [...quote.selections, ...(fields.selections ?? [])],
    rewardSelections: [...quote.rewardSelections, ...(fields.rewardSelections ?? [])],
    catalog: catalogSnapshot(selection, inputs, source, entries),
  };
  const prepared = await invoices.preview(details);
  return {
    ...prepared,
    details,
    stamp: catalogStamp(selection),
    canReroll: source.type === "table",
  };
}

export function createCatalogService(catalog, invoices) {
  function isCurrent({ details, stamp }) {
    const selection = catalogSelection(catalog.list(), details);
    return selection && catalogStamp(selection) === stamp;
  }
  return {
    preview: (fields, values) => prepare(catalog, invoices, fields, values),
    isCurrent,
    async issue({ details, snapshot, stamp }) {
      if (!isCurrent({ details, stamp })) return "CatalogPreviewChanged";
      return invoices.issue(details, snapshot);
    },
  };
}
