import {
  defaultCategory,
  setDefaultCategory,
} from "../../../infrastructure/foundry/catalog/default-category.js";
import { categoryColor } from "../../../core/category-color.js";
import { CATEGORY_FALLBACK_IMAGE } from "../catalog-cards.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";

export function categoryLabel(category) {
  return {
    id: category.id,
    name: category.name,
    label: category.name,
    icon: category.image || CATEGORY_FALLBACK_IMAGE,
    color: categoryColor(category),
  };
}

export function categoryChoices(entries) {
  const categories = entries.filter((entry) => entry.kind === "category");
  const selected = defaultCategory(categories);

  return categories.map((category) => ({
    ...categoryLabel(category),
    selected: selected?.id === category.id,
  }));
}

export function bindCategoryDefaults(body, state) {
  const controls = body.querySelectorAll("[data-category-default]");

  async function choose(button) {
    for (const control of controls) control.disabled = true;

    const entryId = button.dataset.categoryDefault;

    try {
      if (!(await setDefaultCategory(categoryChoices(state.catalog.list()), entryId)))
        return ui.notifications.warn(translate("CatalogRemoveChanged"));
      if (body.isConnected && !state.editing && !state.current) await state.list(entryId);
      state.changed();
    } finally {
      for (const control of controls) control.disabled = false;
    }
  }

  for (const button of controls) {
    button.addEventListener("focus", () => game.tooltip.activate(button));
    button.addEventListener("blur", () => {
      if (game.tooltip.element === button) game.tooltip.deactivate();
    });
    button.addEventListener("click", () => observe(choose(button)));
  }
}
