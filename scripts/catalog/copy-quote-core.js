import { PF2E_COIN_IDS } from "../invoices/pf2e-coins-core.js";
import { catalogSelection } from "./catalog-core.js";
import { priceLines, tenderKey } from "../invoices/tender-core.js";

function linkedService(snapshot, entries) {
  const catalog = snapshot.catalog;
  if (!catalog?.service) return;
  const { attachmentId, placeVariantId, place, variant } = catalog;
  const ids = { serviceId: catalog.service.id, attachmentId, variantId: variant?.id };
  const selection = catalogSelection(entries, ids);
  if (!selection || (place && selection.place?.id !== place.id)) return;
  if (placeVariantId && selection.placeVariant?.id !== placeVariantId) return;
  if (catalog.categories?.some((category) => !entries.some((entry) => entry.id === category.id)))
    return;
  return ids;
}

function currencyKey(line, currencies) {
  if (line.kind !== "currency") return tenderKey(line);
  for (const [key, currency] of currencies) {
    const { match } = JSON.parse(currency.id);
    if (!match) continue;
    const source =
      match.type === "pf2eCoin"
        ? "Compendium.pf2e.equipment-srd.Item." + PF2E_COIN_IDS[match.value]
        : match.value;
    if (source === line.sourceId) return key;
  }
}

function term(line, currencies, service) {
  const amount = line.amount;
  if (line.kind === "loot")
    return { lootTableUuid: line.lootTableUuid, amount, ...(line.pulls && { pulls: line.pulls }) };
  const key = currencyKey(line, currencies);
  const currency = currencies.get(key);
  if (currency) return { tenderId: service ? key : currency.id, amount };
  if (line.sourceId) return { uuid: line.sourceId, amount };
  if (line.kind === "item" && line.match?.type === "source") return { item: line, amount };
  return { tenderId: key, amount };
}

function rolledSelections(rows, key, selection) {
  return (rows ?? []).map((row) => ({
    ...selection(row[key]),
    amount: row.expression ?? "@" + row.name,
  }));
}

function serviceFields(fields, catalog, ids, selection) {
  const plan = catalog.rollPlan;
  if (plan) {
    fields.selections.push(...rolledSelections(plan.charges, "tender", selection));
    fields.rewardSelections.push(...rolledSelections(plan.rewards, "reward", selection));
    fields.copiedRolls = plan;
  }
  return {
    ...fields,
    ...ids,
    inputs: { ...catalog.inputs, ...catalog.itemInputs },
    tableDraws: Object.fromEntries(
      Object.entries(catalog.inputHtml ?? {}).map(([name, html]) => [
        name,
        { value: catalog.inputs[name], html },
      ]),
    ),
    completeTerms: true,
    descriptionEdited: true,
    adjustments: { price: { percent: 0, items: false }, rewards: { percent: 0, items: false } },
  };
}

function originalTerms(line) {
  return line.quoted ?? [line];
}

export function copyQuote(snapshot, entries, currencies, missing = false) {
  const ids = !missing && linkedService(snapshot, entries);
  const { catalog, title, image, description, descriptionFormat, actorId, recipientId } = snapshot;
  const selection = (line) => ({
    ...term(line, currencies, ids),
    ...(line.secret === true && { secret: true }),
  });
  const fields = {
    title: title || catalog?.service?.name || "",
    image,
    description,
    descriptionFormat,
    categoryId: snapshot.category?.id ?? catalog?.categories?.[0]?.id,
    ...snapshot.currencyPolicy,
    selections: priceLines(snapshot).flatMap(originalTerms).map(selection),
    rewardSelections: (snapshot.rewards ?? []).flatMap(originalTerms).map(selection),
    recipients: [{ actorId, recipientId }],
  };
  if (!ids) return { ...fields, fallback: Boolean(catalog) };
  return serviceFields(fields, catalog, ids, selection);
}
