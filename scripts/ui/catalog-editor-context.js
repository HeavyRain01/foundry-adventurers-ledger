import { CURRENCY_ICON_FALLBACK, systemCurrencyIcon } from "../invoices/currency-icons-core.js";
import { currencyAmountFields } from "./currency-amount.js";
import { configuredCurrencyDefinitions, currencyId } from "../invoices/currency-setting.js";
import { tenderKey } from "../invoices/tender-core.js";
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
  const keys = new Set([
    ...tenders.keys(),
    ...price.flatMap(({ tender }) => (tender ? [tender] : [])),
  ]);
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

export function editorCurrencies(transaction = false) {
  const definitions = new Map(
    configuredCurrencyDefinitions().map((tender) => [tenderKey(tender), tender]),
  );
  return Array.from(definitions, ([tenderId, { icon, ...tender }]) => {
    const key = tender.path?.split(".").at(-1);
    const system = game.system.id === "dnd5e" && CONFIG.DND5E.currencies[key];
    const name = system?.label && game.i18n.localize(system.label);
    return {
      id: transaction ? currencyId(tender) : tenderId,
      precision: tender.precision ?? 0,
      step: tender.precision === 2 ? "0.01" : "1",
      label: tender.label,
      currencyName:
        name && tender.label === game.i18n.localize(system.abbreviation) ? name : tender.label,
      icon: icon || systemCurrencyIcon(game.system.id, tender) || CURRENCY_ICON_FALLBACK,
    };
  });
}

function termContext(entry) {
  const { kind, terms } = entry;
  const tenders = editorCurrencies();
  return {
    tables: tableOptions(terms?.source?.tableId),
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
      isNumber: parameter.type === "number",
      isChoice: parameter.type === "choice",
      isTable: parameter.type === "rollTable",
      isRoll: parameter.type === "inlineRoll",
      choices: parameter.options?.join(", "),
    })),
  };
}

function tableOptions(tableId) {
  return referenceOptions(
    game.tables.filter((table) => table.visible),
    tableId,
  );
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
    journals: referenceOptions(catalogJournals(), entry.journalId),
    ...termContext(entry),
  };
}
