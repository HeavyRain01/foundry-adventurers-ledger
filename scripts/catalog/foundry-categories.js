import { defaultCategory, setDefaultCategory } from "./default-category.js";
import { categoryIds, singleCategory } from "./catalog-core.js";

function removalPlan(entries, categoryId) {
  const entry = entries.find((row) => row.kind === "category" && row.id === categoryId);
  if (!entry) return null;
  const services = entries.filter(
    (row) => row.kind === "service" && categoryIds(row).includes(categoryId),
  );
  const categories = entries.filter((row) => row.kind === "category");
  const alternatives = categories
    .filter((row) => row.id !== categoryId)
    .map(({ id: recordId, name }) => ({ id: recordId, name }));
  return {
    entry,
    services,
    alternatives,
    isDefault: defaultCategory(categories)?.id === categoryId,
  };
}

async function removeCategory(plan, replacementId, categoryRemoval, save, deleteRecords) {
  if (!game.user.isGM) return "Forbidden";
  const { entry, services } = plan;
  const current = () => categoryRemoval(entry.id);
  if (JSON.stringify(current()) !== JSON.stringify(plan)) return "CatalogRemoveChanged";
  if (!plan.alternatives.length) return "LastCategory";
  if (plan.isDefault && !plan.alternatives.some((row) => row.id === replacementId))
    return "CatalogRemoveChanged";
  const allowed = (row, action) => game.journal.get(row.id)?.canUserModify(game.user, action);
  if (!allowed(entry, "delete") || services.some((row) => !allowed(row, "update")))
    return "Forbidden";
  for (const service of services) {
    const error = await save({ ...singleCategory(service), categoryId: "" }, service);
    if (error) return error;
  }
  if (JSON.stringify(current()) !== JSON.stringify({ ...plan, services: [] }))
    return "CatalogRemoveChanged";
  if (plan.isDefault && !(await setDefaultCategory(plan.alternatives, replacementId)))
    return "CatalogRemoveChanged";
  const fresh = current();
  if (!fresh?.alternatives.length || fresh.isDefault || fresh.services.length)
    return "CatalogRemoveChanged";
  return (await deleteRecords([entry])) ? null : "CatalogDeleteFailed";
}

export function categoryManagement(list, save, deleteRecords) {
  const categoryRemoval = (categoryId) => removalPlan(list(), categoryId);
  const deleteCategory = (plan, replacementId) =>
    removeCategory(plan, replacementId, categoryRemoval, save, deleteRecords);
  return { categoryRemoval, deleteCategory, saveCategory: save };
}
