import { createStarterRepository } from "../infrastructure/foundry/catalog/foundry-starter.js";
import { createStarterService } from "../domains/catalog/starter/starter-service.js";
import { initializeCategories } from "../infrastructure/foundry/catalog/default-category.js";
import { categoryChoices } from "../ui/catalog/categories/category-defaults.js";
import { createCatalogService } from "../domains/transactions/quotes/catalog-service.js";
import { createFoundryCatalog } from "../infrastructure/foundry/catalog/foundry-catalog.js";
import { serviceOptions } from "../ui/compose/catalog-composer.js";
import { scheduleComposer } from "../ui/scheduling/schedule-composer.js";
import { transactionWorkspace } from "../ui/compose/transaction.js";
import { catalogCard } from "../ui/catalog/catalog-navigation.js";
import { mountCatalogWorkspace } from "../ui/catalog/catalog-workspace.js";
import { translate } from "../infrastructure/foundry/client-messages.js";

export function createCatalogRuntime(invoices, isAuthority, delivery) {
  const catalog = createFoundryCatalog(() => translate("CatalogRecord"));
  const service = createCatalogService(catalog, invoices);
  const oneOff = oneOffService(catalog, invoices);
  const composer = {
    oneOff,
    service,
    entries: () => catalog.list(),
    options: (selection) => serviceOptions(catalog, selection),
    retarget: invoices.retarget,
    ...delivery,
  };

  return {
    starter: createStarterService(createStarterRepository(catalog, isAuthority)),
    initialize: categoryInitializer(catalog, isAuthority),
    service,
    card: (entryId) => catalogCard(catalog, entryId),
    historyEntries: () => catalog.list(),
    editSchedule: scheduleComposer(composer),
    mountComposer: transactionWorkspace(composer),
    mount: (target, destination, start) =>
      mountCatalogWorkspace(target, catalog, destination, start),
  };
}

function oneOffService(catalog, invoices) {
  function resolve(details) {
    const categories = catalog.list().filter((row) => row.kind === "category");

    if (!categories.length && !details.categoryId) return { ...details, category: undefined };

    const entry = categories.find((row) => row.id === details.categoryId);

    if (!entry) return null;

    return {
      ...details,
      category: {
        id: entry.id,
        number: catalog.revisionOf(entry, catalog.list()),
        name: entry.name,
        ...(entry.color && { color: entry.color }),
        ...(entry.image && { image: entry.image }),
      },
    };
  }

  return {
    draw: (tableId) => catalog.roll(tableId, true),
    categories: () => categoryChoices(catalog.list()),
    resolve,
    preview(details) {
      const resolved = resolve(details);

      return resolved ? invoices.preview(resolved) : { error: "CatalogInvalidRelation" };
    },
    issue: ({ details, snapshot }, onIssued) => invoices.issue(details, snapshot, onIssued),
  };
}

function categoryInitializer(catalog, isAuthority) {
  let pending;

  return async () => {
    if (!isAuthority()) return;
    pending ??= initializeCategories(catalog).finally(() => {
      pending = null;
    });
    await pending;
  };
}
