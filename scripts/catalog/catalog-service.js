import { selectedItems, itemDescription } from "../infrastructure/foundry/catalog/item-inputs.js";
import { resolveItemTerms } from "../domains/catalog/services/item-inputs-core.js";
import { changedTerms, editedTerms } from "./quote-edits-core.js";
import * as records from "../domains/catalog/catalog-core.js";
import { resolveInputs } from "../domains/catalog/catalog-terms-core.js";
import { prepareRollTerms } from "./roll-quote-core.js";
import { resolveDrawDescription } from "../foundry/table-description.js";
import { placeAdjustments, selectedTerms } from "./adjustment-core.js";
import { effectiveInputs } from "../domains/catalog/services/input-overrides-core.js";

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
    selections: fields.completeTerms
      ? quote.selections
      : [...quote.selections, ...(fields.selections ?? [])],
    rewardSelections: fields.completeTerms
      ? quote.rewardSelections
      : [...quote.rewardSelections, ...(fields.rewardSelections ?? [])],
    catalog,
  };
}

async function effectSources(catalog, selection, fields) {
  const applies = (setting) => setting?.items && setting.percent;
  if (
    !catalog.rewardSource ||
    !(applies(placeAdjustments(selection).rewards) || applies(fields.adjustments?.rewards))
  )
    return new Set();
  const sources = [...(selectedTerms(selection).rewards ?? []), ...(fields.rewardSelections ?? [])];
  const ids = new Set(sources.map((line) => line.uuid).filter(Boolean));
  const effects = new Set();
  await Promise.all(
    Array.from(ids, async (uuid) => {
      const document = await catalog.rewardSource(uuid);
      if (document?.type === "effect" || document?.documentName === "ActiveEffect")
        effects.add(uuid);
    }),
  );
  return effects;
}

async function prepare(catalog, invoices, fields, values, draws) {
  const entries = catalog.list();
  const selection = records.catalogSelection(entries, fields);
  if (!selection) return { error: "CatalogUnavailable" };
  const tenders = catalog.tenders();
  const effects = await effectSources(catalog, selection, fields);
  const original = selectedTerms(selection);
  const terms = fields.completeTerms ? { ...original, ...editedTerms(fields) } : original;
  const parameters = effectiveInputs(selection);
  const inputs = resolveInputs(parameters, values);
  if (!inputs) return { error: "CatalogInvalidInputs" };
  const items = await selectedItems(catalog, parameters, values);
  const resolved = items && resolveItemTerms(terms, items);
  if (!resolved) return { error: "ItemInputUnavailable" };
  const quote = prepareRollTerms(resolved, parameters, inputs, tenders, {
    copiedRolls: fields.copiedRolls,
    priceCount: fields.priceCount,
    quote: { ...placeAdjustments(selection), ...fields.adjustments },
    effects,
  });
  if (quote.error) return quote;
  const context = { items, catalog, entries, selection, inputs, fields, original, terms };
  return finishPreview(context, parameters, draws, invoices, quote);
}
async function finishPreview(context, parameters, draws, invoices, quote) {
  const { catalog, items, inputs, terms, fields } = context;
  const { tables, source } = descriptionSource(parameters, terms, fields);
  const description = await resolveDescription(
    catalog,
    source,
    tables,
    itemDescription(inputs, items),
    draws,
  );
  if (description.error) return description;
  for (const [name, item] of items) inputs[name] = item.name;
  context.source = source;
  return previewInvoice(
    invoices,
    context,
    quote,
    description,
    draws === undefined && tables.length > 0,
  );
}

async function previewInvoice(invoices, context, quote, description, canDraw) {
  const { fields, selection, source } = context;
  const snapshot = quoteContext(context, quote, description);
  const details = quoteDetails(fields, quote, description.resolved, snapshot);
  const prepared = await invoices.preview(details);
  return {
    ...prepared,
    details,
    stamp: records.catalogStamp(selection),
    canReroll: source.type === "table" || canDraw,
  };
}

function catalogReaders(catalog) {
  return {
    inputsFor(fields) {
      const selection = records.catalogSelection(catalog.list(), fields);
      return selection ? effectiveInputs(selection) : [];
    },
    artworkFor: (fields) => listingArtwork(records.catalogSelection(catalog.list(), fields)),
    termsFor(fields) {
      const selection = records.catalogSelection(catalog.list(), fields);
      return selection && selectedTerms(selection);
    },
    adjustmentsFor(fields) {
      const selection = records.catalogSelection(catalog.list(), fields);
      return selection && placeAdjustments(selection);
    },
  };
}

export function createCatalogService(catalog, invoices) {
  function isCurrent({ details, stamp }) {
    const selection = records.catalogSelection(catalog.list(), details);
    return selection && records.catalogStamp(selection) === stamp;
  }
  return {
    ...catalogReaders(catalog),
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

function quoteContext(context, quote, description) {
  const { catalog, entries, selection, inputs, source, fields, original, terms } = context;
  const snapshot = records.catalogSnapshot(selection, inputs, source, entries, terms.rewards);
  if (catalog.revisionOf)
    snapshot.versions = Object.values(selection)
      .filter((row) => row && !(row === selection.variant && selection.placeVariant?.local))
      .concat(
        entries.filter((row) => snapshot.categories.some((category) => category.id === row.id)),
      )
      .map((row) => ({
        id: row.id,
        name: row.name,
        kind: row.kind,
        number: catalog.revisionOf(row, entries),
      }));
  if (context.items.size)
    snapshot.itemInputs = Object.fromEntries(
      Array.from(context.items, ([key, item]) => [key, item.uuid]),
    );
  if (fields.completeTerms) snapshot.changedTerms = changedTerms(original, terms);
  if (quote.rollPlan) snapshot.rollPlan = quote.rollPlan;
  if (Object.keys(description.inputHtml).length) snapshot.inputHtml = description.inputHtml;
  return snapshot;
}
function descriptionSource(parameters, terms, fields) {
  const tables = parameters.filter(({ type }) => type === "rollTable");
  const source = fields.descriptionOverride
    ? { ...fields.descriptionOverride, type: "text" }
    : terms.source;
  return { tables, source };
}
