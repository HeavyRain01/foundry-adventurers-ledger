import { LOCALE_PREFIX, MODULE_ID } from "../../../core/identity.js";

const SETTING = "defaultCategoryId";

export function registerDefaultCategory() {
  game.settings.register(MODULE_ID, SETTING, {
    name: `${LOCALE_PREFIX}.DefaultQuoteCategory`,
    scope: "world",
    config: false,
    type: String,
    default: "",
  });
}

export function defaultCategory(categories) {
  const saved = game.settings.get(MODULE_ID, SETTING);

  return categories.find((entry) => entry.id === saved) ?? categories[0];
}

export function setDefaultCategory(categories, categoryId) {
  if (!game.user.isGM || !categories.some((entry) => entry.id === categoryId)) return false;

  return game.settings.set(MODULE_ID, SETTING, categoryId);
}

export async function initializeCategories(catalog) {
  const categories = catalog.list().filter((entry) => entry.kind === "category");
  const next = defaultCategory(categories)?.id ?? "";

  if (game.user.isGM && game.settings.get(MODULE_ID, SETTING) !== next)
    await game.settings.set(MODULE_ID, SETTING, next);
}
