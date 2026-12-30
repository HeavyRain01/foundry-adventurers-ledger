import { editorCurrencies } from "../currencies/editor-currencies.js";
import { currencyAmountFields } from "../currencies/currency-amount.js";
import { catalogTenders } from "../../infrastructure/foundry/catalog/foundry-catalog.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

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
  const keys = new Set([
    ...tenders.keys(),
    ...price.flatMap(({ tender }) => (tender ? [tender] : [])),
  ]);

  return Array.from(keys, (key) => {
    const line = price.find(({ tender }) => tender === key);

    return {
      key,
      label: tenders.get(key)?.label ?? translate("CatalogMissingTender", { tender: key }),
      quantity: line?.parameter ? `@${line.parameter}` : (line?.expression ?? line?.amount),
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
  const tenders = editorCurrencies();

  return {
    tableId: terms?.source?.tableId,
    tableSource: terms?.source?.type === "table",
    textSource: terms?.source?.type === "text" || (!terms && kind === "service"),
    description: terms?.source?.text,
    descriptionFormat: terms?.source?.format,
    tenders,
    priceCurrencies: currencyAmountFields(tenders, terms?.price),
    rewardCurrencies: currencyAmountFields(tenders, terms?.rewards),
    canOverride: kind !== "service",
    rewardOverride: Boolean(terms?.rewards),
    clearPrice: terms?.price?.length === 0,
    priceRows: priceRows(terms?.price),
    parameters: (entry.parameters ?? []).map((parameter) => ({
      ...parameter,
      isItem: parameter.type === "item",
      isNumber: parameter.type === "number",
      isChoice: parameter.type === "choice",
      isTable: parameter.type === "rollTable",
      isRoll: parameter.type === "inlineRoll",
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
    serviceForm: kind === "service",
    isRelative: ["variant", "attachment"].includes(kind),
    hasService: Boolean(entry.serviceId),
    isAttachment: kind === "attachment",
    isPlaceVariant: kind === "placeVariant",
    hasTerms: !["category", "place"].includes(kind),
    places: entryOptions(entry, entries, "place", "placeId"),
    services: entryOptions(entry, entries, "service", "serviceId"),
    attachments: entryOptions(entry, entries, "attachment", "attachmentId"),
    variants: entryOptions(entry, entries, "variant", "variantId"),
    ...termContext(entry),
  };
}
