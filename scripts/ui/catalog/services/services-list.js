import { filterCatalogCards } from "../folders/folder-results.js";
import { updateFolderCount } from "../folders/folder-view.js";
import { categoryIds } from "../../../domains/catalog/categories/categories-core.js";
import { catalogTenders } from "../../../infrastructure/foundry/catalog/foundry-catalog.js";
import { summaryContext } from "./service-presentation.js";
import { rewardSource } from "../../blocks/term-editor/reward-visibility.js";
import { cardContext } from "../catalog-cards.js";
import { catalogLabel } from "../catalog-editor-context.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

export const serviceFilters = Object.freeze({ query: "", category: "", status: "active" });

function priceLabel(line, tenders) {
  const label = line.item?.label ?? tenders.get(line.tender)?.label ?? translate("Unavailable");
  const amount = line.expression ?? line.amount ?? 1;

  return line.parameter
    ? translate("ServiceInputPrice", { amount, label, input: line.parameter })
    : translate("PriceLine", { amount, label });
}

async function rewardLabel(
  { tenderId, lootTableUuid, uuid = lootTableUuid, amount, parameter, expression, pulls },
  tenders,
  sources,
) {
  if (uuid && !sources.has(uuid)) sources.set(uuid, rewardSource(uuid));

  const label = tenderId ? tenders.get(tenderId)?.label : (await sources.get(uuid))?.name;

  return translate("PriceLine", {
    amount:
      lootTableUuid && pulls > 1
        ? `${pulls} × ${amount}`
        : parameter
          ? "@" + parameter
          : (expression ?? amount),
    label: label ?? translate("Unavailable"),
  });
}

export async function serviceTermLabels(terms, tenders = catalogTenders(), sources = new Map()) {
  return {
    price: (terms?.price ?? []).map((line) => priceLabel(line, tenders)),
    rewards: await Promise.all(
      (terms?.rewards ?? []).map((line) => rewardLabel(line, tenders, sources)),
    ),
  };
}

function serviceCard(entry, entries, nameCounts) {
  const card = cardContext(entry, entries);
  const label = catalogLabel(entry);

  return {
    ...card,
    label,
    title: nameCounts.get(entry.name) > 1 ? label : entry.name,
    showStart: card.canStart,
    categories: categoryIds(entry),
    ...summaryContext(entry, entries),
    variationCount: translate(card.children.length === 1 ? "VariationCountOne" : "VariationCount", {
      count: card.children.length,
    }),
  };
}

export function servicesContext(entries) {
  const services = entries.filter((entry) => entry.kind === "service");
  const nameCounts = new Map();

  for (const { name } of services) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);

  return {
    categories: entries.filter((entry) => entry.kind === "category"),
    rows: services.map((entry) => serviceCard(entry, entries, nameCounts)),
  };
}

function matches(card, { category, status }, query) {
  return (
    (status === "all" || (status === "archived") === Boolean(card.archived)) &&
    (!category || card.categories.includes(category)) &&
    (!query ||
      card.name.toLocaleLowerCase().includes(query) ||
      card.description.toLocaleLowerCase().includes(query))
  );
}

function filterCards(body, context, filters) {
  const query = filters.query.trim().toLocaleLowerCase();
  const visible = filterCatalogCards(body, context, "[data-service-card]", query, (row) =>
    matches(row, filters, query),
  );

  updateFolderCount(
    body,
    visible,
    translate(visible === 1 ? "ServiceCountOne" : "ServiceCount", { count: visible }),
  );
}

export function bindServiceFilters(body, context, filters) {
  const controls = body.querySelector(".invoices-filter-block");
  const apply = () => filterCards(body, context, filters);
  const fields = controls.querySelectorAll("[name]");

  for (const field of fields) {
    field.value = filters[field.name];
    if (field.name === "category" && field.selectedIndex < 0) {
      filters.category = "";
      field.value = "";
    }
    field.addEventListener("input", () => {
      filters[field.name] = field.value;
      apply();
    });
  }
  body.querySelector("[data-service-clear]")?.addEventListener("click", () => {
    Object.assign(filters, serviceFilters);
    for (const field of fields) field.value = filters[field.name];
    apply();
    controls.querySelector('[name="query"]').focus();
  });
  apply();
}
