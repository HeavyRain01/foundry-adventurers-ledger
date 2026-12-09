import { LOCALE_PREFIX, MODULE_ID } from "../core/identity.js";

const SETTING = "defaultCategoryId";
const STARTERS = ["General", "Transport", "Deliveries", "Lodging"];
const SEEDING = "initializing-starter-categories";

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
  return (
    categories.find((entry) => entry.id === saved) ??
    categories.find(
      (entry) => entry.name === game.i18n.localize(`${LOCALE_PREFIX}.StarterGeneral`),
    ) ??
    categories[0]
  );
}

export function setDefaultCategory(categories, categoryId) {
  if (!game.user.isGM || !categories.some((entry) => entry.id === categoryId)) return false;
  return game.settings.set(MODULE_ID, SETTING, categoryId);
}

export async function initializeCategories(catalog) {
  const entries = catalog.list();
  const categories = entries.filter((entry) => entry.kind === "category");
  const saved = game.settings.get(MODULE_ID, SETTING);
  if (categories.some((entry) => entry.id === saved)) return;
  const fresh = !saved && !entries.length && !game.folders.get("advLedgrJournal0");
  if (fresh) await game.settings.set(MODULE_ID, SETTING, SEEDING);
  const starters = fresh || saved === SEEDING ? STARTERS : categories.length ? [] : ["General"];
  for (const key of starters) {
    const name = game.i18n.localize(`${LOCALE_PREFIX}.Starter${key}`);
    if (categories.some((entry) => entry.name === name)) continue;
    const description = game.i18n.localize(`${LOCALE_PREFIX}.Starter${key}Description`);
    const error = await catalog.saveCategory({ kind: "category", name, description }, null);
    if (error) throw Error(game.i18n.localize(`${LOCALE_PREFIX}.${error}`));
  }
  const options = catalog.list().filter((entry) => entry.kind === "category");
  await setDefaultCategory(options, defaultCategory(options).id);
}
