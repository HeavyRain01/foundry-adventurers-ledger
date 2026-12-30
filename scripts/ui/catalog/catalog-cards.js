import { tableName } from "../blocks/table-reference/table-reference.js";
import { defaultCategory } from "../../infrastructure/foundry/catalog/default-category.js";
import { categoryIds } from "../../domains/catalog/categories/categories-core.js";
import {
  catalogJournals,
  catalogTenders,
} from "../../infrastructure/foundry/catalog/foundry-catalog.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { descriptionExcerpt } from "../blocks/rich-description/descriptions.js";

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

export function serviceCount(count) {
  return translate(count === 1 ? "ServiceCountOne" : "ServiceCount", { count });
}

function linkedCategories(entry, entries) {
  return categoryIds(entry).flatMap((categoryId) => {
    const category = entries.find((item) => item.id === categoryId);

    return category ? [category] : [];
  });
}

export const PLACE_FALLBACK_IMAGE = "icons/svg/castle.svg";

export const CATEGORY_FALLBACK_IMAGE = "icons/svg/book.svg";

export function cardContext(entry, entries, detail = false) {
  const { id: entryId, kind, image, archived, terms } = entry;
  const description = entry.description ?? terms?.source?.text;
  const descriptionFormat = entry.descriptionFormat ?? terms?.source?.format;
  const categories = linkedCategories(entry, entries);
  const children = related(entry, entries);

  return {
    id: entryId,
    kind,
    artwork: image,
    image: image || { category: CATEGORY_FALLBACK_IMAGE, place: PLACE_FALLBACK_IMAGE }[kind],
    archived,
    tags: categories.map((category) => category.name),
    linkedCategories: detail && categories,
    journal: catalogJournals().find((document) => document.id === entry.journalId),
    name: entry.name,
    description: detail
      ? description
      : descriptionExcerpt(description, descriptionFormat).slice(0, 180),
    descriptionFormat: detail ? descriptionFormat : null,
    children,
    serviceCount: kind === "category" && serviceCount(children.length),
    canStart:
      kind === "category"
        ? children.some((service) => !service.archived)
        : Boolean(transactionSelection(entry, entries)),
    ...(kind === "category" && categoryStatus(entry, entries)),
    draggable: kind === "category" || kind === "service",
  };
}

export function termNames(terms, field, tenders) {
  if (field === "source") {
    if (terms?.source?.type === "table")
      return tableName(terms.source.tableId) ?? translate("Unavailable");

    return descriptionExcerpt(terms?.source?.text, terms?.source?.format);
  }
  if (field === "rewards") return terms?.rewards?.length ?? translate("None");

  return (
    terms?.price
      ?.map(({ tender, amount, expression, parameter, item }) =>
        translate("PriceLine", {
          amount: expression ?? amount ?? "@" + parameter,
          label: item?.label ?? tenders.get(tender)?.label ?? translate("Unavailable"),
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

function categoryStatus(entry, entries) {
  const categories = entries.filter((row) => row.kind === "category");

  return {
    isDefault: defaultCategory(categories)?.id === entry.id,
  };
}

export function linkedService({ id: serviceId, name, image, archived }) {
  return {
    id: serviceId,
    name,
    image: image || "icons/svg/wingfoot.svg",
    archived,
    canStart: !archived,
  };
}
