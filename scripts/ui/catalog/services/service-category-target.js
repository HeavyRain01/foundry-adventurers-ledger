import { categoryIds } from "../../../domains/catalog/categories/categories-core.js";
import { bindServiceDrop } from "../catalog-relations.js";
import { categoryChoices, categoryLabel } from "../categories/category-defaults.js";
import { prepareCategoryBrowser } from "../categories/category-picker.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../../templates/dom.js";

async function browseCategories(root, target, choices, choose) {
  const content = await renderDialogContent("category-browser", { choices, rowPicker: true });

  if (!target.isConnected || root.querySelector("dialog[open]")) return;
  root.querySelector("dialog")?.remove();

  const dialog = content.firstElementChild;

  root.append(dialog);
  dialog.addEventListener("click", (event) => {
    const choice = event.target.closest("[data-category-choice]");

    if (!choice || choice.disabled) return;
    if (!choose(choice.dataset.categoryChoice)) {
      choice.disabled = true;
      ui.notifications.warn(translate("CatalogEditChanged"));

      return;
    }
    dialog.close();
  });
  dialog.addEventListener("close", () => {
    if (!dialog.isConnected) return;
    dialog.remove();
    target.focus();
  });
  prepareCategoryBrowser(
    dialog,
    (choice) => !choice.disabled || choice.getAttribute("aria-pressed") === "true",
  )(target);
}

async function showCategory(target, category, fallback) {
  const pending = document.createTextNode(category?.name || fallback);

  target.replaceChildren(pending);
  if (!category) return;

  const label = await renderDialogContent("category-label", categoryLabel(category));

  pending.replaceWith(...label.children);
}

function bindTargetTooltip(target) {
  target.addEventListener("focus", () => game.tooltip.activate(target));
  target.addEventListener("blur", () => {
    if (game.tooltip.element === target) game.tooltip.deactivate();
  });
}

function draftCategory(root, target, lookup, initialId) {
  const remove = root.querySelector("[data-category-remove]");
  const field = root.querySelector("[name=categoryId]");

  function paint() {
    const category = lookup(field.value);
    const name = category?.name || translate("Unavailable");

    observe(showCategory(target, category, field.value ? name : translate("ServiceCategoryDrop")));
    remove.hidden = !field.value;

    const removeLabel = translate("RemoveServiceCategory", { name });

    remove.setAttribute("aria-label", removeLabel);
    remove.dataset.tooltipText = removeLabel;
  }

  function choose(categoryId) {
    if (categoryId && !lookup(categoryId)) return false;
    field.value = categoryId;
    paint();
    field.dispatchEvent(new Event("change", { bubbles: true }));

    return true;
  }

  field.value = initialId || "";
  paint();
  remove.addEventListener("click", () => {
    choose("");
    target.focus();
  });

  return { choose, paint, field };
}

export function bindServiceCategory(form, catalog, entry) {
  const root = form.querySelector("[data-service-category]");

  if (!root) return;

  const target = root.querySelector("[data-category-target]");

  bindTargetTooltip(target);

  const lookup = (categoryId) =>
    catalog.list().find((item) => item.id === categoryId && item.kind === "category");
  const { choose, paint, field } = draftCategory(root, target, lookup, categoryIds(entry)[0]);

  bindServiceDrop(target, {
    service: lookup,
    preview: ({ name }) => {
      target.classList.add("invoices-valid-drop");
      target.textContent = translate("CategoryDrop", { name });
    },
    clear: () => {
      target.classList.remove("invoices-valid-drop");
      paint();
    },
    link: (category) => choose(category.id),
  });
  target.addEventListener("click", () => {
    const choices = categoryChoices(catalog.list()).map((choice) => ({
      ...choice,
      selected: choice.id === field.value,
    }));

    observe(browseCategories(root, target, choices, choose));
  });
}
