import { catalogJournals, catalogTenders } from "../catalog/foundry-catalog.js";
import { translate } from "./dialogs.js";

export const kindLabels = Object.freeze({
  category: "CatalogCategory",
  place: "CatalogPlace",
  service: "CatalogService",
  variant: "CatalogVariant",
  attachment: "CatalogAttachment",
  placeVariant: "CatalogPlaceVariant",
});

export function catalogLabel(entry) {
  return translate("CatalogIdentifiedName", { name: entry.name, id: entry.id.slice(-4) });
}

function referenceOptions(entries, selectedId) {
  const options = entries.map((entry) => ({
    id: entry.id,
    label: catalogLabel(entry),
    selected: entry.id === selectedId,
  }));
  if (selectedId && !options.some(({ selected }) => selected))
    options.push({ id: selectedId, label: translate("Unavailable"), selected: true });
  return options;
}

function priceRows(price = []) {
  const tenders = catalogTenders();
  const keys = new Set([...tenders.keys(), ...price.map(({ tender }) => tender)]);
  return Array.from(keys, (key) => {
    const line = price.find(({ tender }) => tender === key);
    return {
      key,
      label: tenders.get(key)?.label ?? translate("CatalogMissingTender", { tender: key }),
      quantity: line?.parameter ? `@${line.parameter}` : line?.amount,
    };
  });
}

function entryOptions(entry, entries, kind, field) {
  return referenceOptions(
    entries.filter((record) => record.kind === kind),
    entry[field],
  );
}

function termContext(entry) {
  const { kind, terms } = entry;
  return {
    tables: referenceOptions(
      game.tables.filter((table) => table.visible),
      terms?.source?.tableId,
    ),
    tableSource: terms?.source?.type === "table",
    textSource: terms?.source?.type === "text" || (!terms && kind === "service"),
    description: terms?.source?.text,
    descriptionFormat: terms?.source?.format,
    tenders: Array.from(catalogTenders(), ([tenderId, tender]) => ({
      id: tenderId,
      label: tender.label,
    })),
    canOverride: kind !== "service",
    rewardOverride: Boolean(terms?.rewards),
    clearPrice: terms?.price?.length === 0,
    priceRows: priceRows(terms?.price),
    parameters: (entry.parameters ?? []).map((parameter) => ({
      ...parameter,
      isNumber: parameter.type === "number",
      isChoice: parameter.type === "choice",
      choices: parameter.options?.join(", "),
    })),
  };
}

export function editorContext(entry, entries) {
  const { kind } = entry;
  return {
    entry,
    hasOwnDescription: ["place", "category"].includes(kind),
    canSetImage: ["service", "place", "category", "variant"].includes(kind),
    canLinkJournal: ["service", "place", "category"].includes(kind),
    isService: kind === "service",
    isRelative: ["variant", "attachment"].includes(kind),
    hasService: Boolean(entry.serviceId),
    isAttachment: kind === "attachment",
    isPlaceVariant: kind === "placeVariant",
    hasTerms: !["category", "place"].includes(kind),
    categories: entryOptions(entry, entries, "category", "categoryId"),
    tags: entries
      .filter(({ kind }) => kind === "category")
      .map((category) => ({
        id: category.id,
        label: category.name,
        selected: entry.categoryIds?.includes(category.id),
      })),
    places: entryOptions(entry, entries, "place", "placeId"),
    services: entryOptions(entry, entries, "service", "serviceId"),
    attachments: entryOptions(entry, entries, "attachment", "attachmentId"),
    variants: entryOptions(entry, entries, "variant", "variantId"),
    journals: referenceOptions(catalogJournals(), entry.journalId),
    ...termContext(entry),
  };
}
