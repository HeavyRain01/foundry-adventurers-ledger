import { categoryIds } from "../catalog/catalog-core.js";
import { catalogJournals, catalogTenders } from "../catalog/foundry-catalog.js";
import { translate } from "./dialogs.js";
import { descriptionExcerpt } from "./descriptions.js";

export function transactionSelection(entry, entries) {
  if (entry.kind === "service" && !entry.archived) return { serviceId: entry.id };
  if (entry.kind === "category") return { categoryId: entry.id };
  if (entry.kind === "place") return { placeId: entry.id };
  if (entry.kind === "variant") {
    const service = entries.find(({ id: entryId }) => entryId === entry.serviceId);
    if (service && !service.archived) return { serviceId: service.id, variantId: entry.id };
  }
  if (entry.kind === "attachment") {
    const service = entries.find(({ id: entryId }) => entryId === entry.serviceId);
    if (service && !service.archived)
      return { serviceId: service.id, attachmentId: entry.id, placeId: entry.placeId };
  }
  if (entry.kind === "placeVariant") {
    const attachment = entries.find(({ id: entryId }) => entryId === entry.attachmentId);
    const selection = attachment && transactionSelection(attachment, entries);
    if (selection) return { ...selection, variantId: entry.variantId };
  }
  return null;
}

function related(entry, entries) {
  if (entry.kind === "place") return entries.filter((item) => item.placeId === entry.id);
  if (entry.kind === "attachment") return entries.filter((item) => item.attachmentId === entry.id);
  if (entry.kind === "category")
    return entries.filter(
      (item) => item.kind === "service" && categoryIds(item).includes(entry.id),
    );
  if (entry.kind === "service")
    return entries.filter((item) => item.kind === "variant" && item.serviceId === entry.id);
  return [];
}

export function cardContext(entry, entries, detail = false) {
  const { id: entryId, kind, image, archived, terms } = entry;
  const journal = catalogJournals().find((document) => document.id === entry.journalId);
  const description = entry.description ?? terms?.source?.text;
  const descriptionFormat = entry.descriptionFormat ?? terms?.source?.format;
  const tags = categoryIds(entry).flatMap((categoryId) => {
    const category = entries.find((item) => item.id === categoryId);
    return category ? [category.name] : [];
  });
  return {
    id: entryId,
    kind,
    image,
    archived,
    tags,
    journal,
    name: entry.name,
    description: detail
      ? description
      : descriptionExcerpt(description, descriptionFormat).slice(0, 180),
    descriptionFormat: detail ? descriptionFormat : null,
    children: related(entry, entries),
    canStart: Boolean(transactionSelection(entry, entries)),
    draggable: kind === "category" || kind === "service",
  };
}

export function serviceDetail(entry, entries, children) {
  if (entry.kind === "variant") {
    const parent = entries.find((item) => item.kind === "service" && item.id === entry.serviceId);
    return { parent };
  }
  if (entry.kind !== "service") return null;
  const tenders = catalogTenders();
  return {
    isService: true,
    variations: children.map((variation) => ({
      ...cardContext(variation, entries),
      price: termNames({ ...entry.terms, ...variation.terms }, "price", tenders),
    })),
  };
}

function termNames(terms, field, tenders) {
  if (field === "source") {
    if (terms?.source?.type === "table")
      return game.tables.get(terms.source.tableId)?.name ?? translate("Unavailable");
    return descriptionExcerpt(terms?.source?.text, terms?.source?.format);
  }
  if (field === "rewards") return terms?.rewards?.length ?? translate("None");
  return (
    terms?.price
      ?.map(({ tender, amount, parameter }) =>
        translate("PriceLine", {
          amount: amount ?? "@" + parameter,
          label: tenders.get(tender)?.label ?? translate("Unavailable"),
        }),
      )
      .join(translate("PriceSeparator")) || translate("None")
  );
}

export function detailTerms(entry, entries) {
  const attachment = entries.find(({ id: entryId }) => entryId === entry.attachmentId);
  const service = entries.find(
    ({ id: entryId }) => entryId === (entry.serviceId ?? attachment?.serviceId),
  );
  const variant = entries.find(({ id: entryId }) => entryId === entry.variantId);
  if (!service) return null;
  const tenders = catalogTenders();
  const inherited = { ...service.terms, ...attachment?.terms, ...variant?.terms };
  return [
    ["source", "InheritDescription"],
    ["price", "InheritPrice"],
    ["rewards", "InheritRewards"],
  ].map(([field, label]) => ({
    field,
    label: translate(label),
    overridden: Object.hasOwn(entry.terms ?? {}, field),
    inherited: termNames(inherited, field, tenders),
    local: termNames(entry.terms, field, tenders),
  }));
}
