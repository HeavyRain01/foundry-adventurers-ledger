import { catalogSelection, catalogSnapshot, catalogStamp } from "./catalog-core.js";
import { resolveInputs } from "./catalog-terms-core.js";
import { prepareRollTerms } from "./roll-quote-core.js";
import { resolveDrawDescription } from "../foundry/table-description.js";
import { resolveServiceTerms } from "./service-terms-core.js";
import { effectiveInputs } from "./input-overrides-core.js";

function selectedTerms(selection) {
  return resolveServiceTerms(selection.service.terms, {
    placeTerms: selection.attachment?.terms,
    variantTerms: selection.variant?.terms,
    placeVariantTerms: selection.placeVariant?.terms,
  });
}

async function collectDraws(catalog, tables, inputs, draws) {
  const rich = [];
  for (const { name, tableId } of tables) {
    const cached = draws?.[name];
    const drawResult =
      draws === undefined
        ? await catalog.roll(tableId, true)
        : cached?.tableId === tableId && cached;
    const text = typeof drawResult === "string" ? drawResult : drawResult?.value;
    if (!text && !drawResult?.html) return null;
    inputs[name] = text ?? "";
    if (drawResult.html) rich.push([name, drawResult]);
  }
  return Object.fromEntries(rich);
}

async function resolveDescription(catalog, source, tables, inputs, draws) {
  const rich = await collectDraws(catalog, tables, inputs, draws);
  if (!rich) return { error: "CatalogTableUnavailable" };
  const generated = source.type === "table" ? await catalog.roll(source.tableId) : source.text;
  if (source.type === "table" && !generated) return { error: "CatalogTableUnavailable" };
  const resolved = resolveDrawDescription(generated ?? "", inputs, source.format, rich);
  if (resolved.description === null) return { error: "CatalogInvalidDescription" };
  const inputHtml = Object.fromEntries(
    Object.entries(rich).map(([name, draw]) => [name, draw.html]),
  );
  return { resolved, inputHtml };
}

function quoteDetails(fields, quote, description, catalog) {
  return {
    ...fields,
    ...description,
    selections: [...quote.selections, ...(fields.selections ?? [])],
    rewardSelections: [...quote.rewardSelections, ...(fields.rewardSelections ?? [])],
    catalog,
  };
}

async function prepare(catalog, invoices, fields, values, draws) {
  const entries = catalog.list();
  const selection = catalogSelection(entries, fields);
  if (!selection) return { error: "CatalogUnavailable" };
  const terms = selectedTerms(selection);
  const parameters = effectiveInputs(selection);
  const inputs = resolveInputs(parameters, values);
  if (!inputs) return { error: "CatalogInvalidInputs" };
  const quote = prepareRollTerms(terms, parameters, inputs, catalog.tenders());
  if (quote.error) return quote;
  const tables = parameters.filter(({ type }) => type === "rollTable");
  const source = fields.descriptionOverride
    ? { ...fields.descriptionOverride, type: "text" }
    : terms.source;
  const description = await resolveDescription(catalog, source, tables, inputs, draws);
  if (description.error) return description;
  const snapshotContext = catalogSnapshot(selection, inputs, source, entries);
  if (quote.rollPlan) snapshotContext.rollPlan = quote.rollPlan;
  if (Object.keys(description.inputHtml).length) snapshotContext.inputHtml = description.inputHtml;
  const details = quoteDetails(fields, quote, description.resolved, snapshotContext);
  const prepared = await invoices.preview(details);
  return {
    ...prepared,
    details,
    stamp: catalogStamp(selection),
    canReroll: source.type === "table" || (draws === undefined && tables.length > 0),
  };
}

export function createCatalogService(catalog, invoices) {
  function isCurrent({ details, stamp }) {
    const selection = catalogSelection(catalog.list(), details);
    return selection && catalogStamp(selection) === stamp;
  }
  return {
    inputsFor(fields) {
      const selection = catalogSelection(catalog.list(), fields);
      return selection ? effectiveInputs(selection) : [];
    },
    artworkFor: (fields) => listingArtwork(catalogSelection(catalog.list(), fields)),
    termsFor(fields) {
      const selection = catalogSelection(catalog.list(), fields);
      return selection && selectedTerms(selection);
    },
    draw: (tableId) => catalog.roll(tableId, true),
    preview: (fields, values, draws) => prepare(catalog, invoices, fields, values, draws),
    isCurrent,
    async issue({ details, snapshot, stamp }, onIssued) {
      if (!isCurrent({ details, stamp })) return "CatalogPreviewChanged";
      return invoices.issue(details, snapshot, onIssued);
    },
  };
}

function listingArtwork(listing) {
  return (
    listing?.placeVariant?.image ||
    listing?.variant?.image ||
    listing?.attachment?.image ||
    listing?.service.image ||
    ""
  );
}
