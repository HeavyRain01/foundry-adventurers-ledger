import { defaultCategory, initializeCategories, setDefaultCategory } from "./default-category.js";
import {
  removalPlan,
  singleCategory,
} from "../../../domains/catalog/categories/categories-core.js";

async function removeCategory(plan, replacementId, categoryRemoval, save, deleteRecords) {
  if (!game.user.isGM) return "Forbidden";

  const { entry, services } = plan;
  const current = () => categoryRemoval(entry.id);

  if (JSON.stringify(current()) !== JSON.stringify(plan)) return "CatalogRemoveChanged";

  const replace = plan.isDefault && plan.alternatives.length > 0;

  if (replace && !plan.alternatives.some((row) => row.id === replacementId))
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
  if (replace && !(await setDefaultCategory(plan.alternatives, replacementId)))
    return "CatalogRemoveChanged";

  const fresh = current();

  if (!fresh || fresh.services.length || (fresh.isDefault && fresh.alternatives.length))
    return "CatalogRemoveChanged";

  return (await deleteRecords([entry])) ? null : "CatalogDeleteFailed";
}

export function categoryManagement(list, save, deleteRecords) {
  const categoryRemoval = (categoryId) => removalPlan(list(), categoryId, defaultCategory);

  async function deleteCategory(plan, replacementId) {
    const error = await removeCategory(plan, replacementId, categoryRemoval, save, deleteRecords);

    if (!error && !plan.alternatives.length) await initializeCategories({ list });

    return error;
  }

  async function saveCategory(entry, previous, saved) {
    const error = await save(entry, previous, saved);

    if (!error && !previous) await initializeCategories({ list });

    return error;
  }

  return { categoryRemoval, deleteCategory, saveCategory };
}
