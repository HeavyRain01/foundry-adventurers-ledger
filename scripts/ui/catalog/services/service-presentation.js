import { tableName } from "../../blocks/table-reference/table-reference.js";
import { categoryColor } from "../../../core/category-color.js";
import { categoryIds } from "../../../domains/catalog/categories/categories-core.js";
import { CATEGORY_FALLBACK_IMAGE } from "../catalog-cards.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

function fieldLabels(terms = {}) {
  return [
    ["source", "Description"],
    ["price", "CatalogPrice"],
    ["rewards", "Rewards"],
  ]
    .filter(([field]) => Object.hasOwn(terms, field))
    .map(([, key]) => translate(key));
}

export function overrideSummary({ terms, image }) {
  const labels = fieldLabels(terms);

  if (terms?.inputs?.length) labels.push(...terms.inputs.map((input) => input.name));
  if (image) labels.push(translate("CatalogServiceImage"));

  return labels.length
    ? translate("CatalogOverrides", { fields: labels.join(translate("PriceSeparator")) })
    : translate("CatalogInheritsAll");
}

export function variationStatus(variant, local) {
  if (variant.local) return translate("PlaceOnly");
  if (!local?.excluded) return overrideSummary(local ?? {});

  const extra =
    Object.keys(local.terms ?? {}).length || local.image
      ? translate("VariationSummarySeparator") + overrideSummary(local)
      : "";

  return translate("PlaceExcluded") + extra;
}

export function summaryContext(service, entries, variations = []) {
  const categoryId = categoryIds(service)[0];
  const category = entries.find((row) => row.kind === "category" && row.id === categoryId);

  return {
    category: category && {
      ...category,
      color: categoryColor(category),
      artwork: category.image,
      image: category.image || CATEGORY_FALLBACK_IMAGE,
    },
    variations: variations.map((row) => ({
      id: row.id,
      canStart: !service.archived,
      name: row.name,
      artwork: row.image || service.image,
      image: row.image || service.image || "icons/svg/wingfoot.svg",
      summary: overrideSummary(row),
    })),
  };
}

export function catalogInputs(parameters = []) {
  const labels = {
    number: "CatalogNumber",
    text: "CatalogText",
    choice: "CatalogChoice",
    item: "CatalogItem",
    rollTable: "CatalogTable",
    inlineRoll: "InlineRoll",
  };

  return parameters.map(({ name, type, options, tableId, formula }) => {
    const input = { name, type: translate(labels[type] ?? "CatalogText") };

    if (type === "inlineRoll") return { ...input, hint: formula };
    if (type === "rollTable") {
      const hint = tableName(tableId);

      return hint ? { ...input, tableId, hint } : { ...input, hint: translate("Unavailable") };
    }

    return { ...input, hint: type === "number" ? "@" + name : options?.join(", ") };
  });
}
