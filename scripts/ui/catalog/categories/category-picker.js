import { closeDialogOnEscape, preventSearchSubmit } from "../../../input/native-controls.js";
import { bindQuoteBrowser, showQuoteBrowser } from "../../compose/quotes/quote-browser.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

function positionBrowser(dialog, anchor) {
  const rect = anchor.getBoundingClientRect();
  const left = Math.min(rect.left, window.innerWidth - dialog.offsetWidth - 8);
  const top = Math.min(rect.top, window.innerHeight - dialog.offsetHeight - 8);

  Object.assign(dialog.style, { left: Math.max(8, left) + "px", top: Math.max(8, top) + "px" });
}

function filterCategories(dialog, search, include) {
  const results = dialog.querySelectorAll("[data-category-choice]");
  const query = search.value.trim().toLocaleLowerCase();
  let matches = 0;

  for (const choice of results) {
    choice.hidden = !include(choice) || !choice.title.toLocaleLowerCase().includes(query);
    if (!choice.hidden) matches++;
  }

  const resultsPane = dialog.querySelector(".invoices-category-browser__results");

  if (resultsPane) resultsPane.scrollTop = 0;
  else dialog.scrollTop = 0;
  dialog.querySelector("[data-category-empty]").hidden = matches > 0;
}

export function prepareCategoryBrowser(dialog, include = (choice) => !choice.disabled) {
  const search = dialog.querySelector("[data-category-search]");

  closeDialogOnEscape(dialog);
  preventSearchSubmit(search);
  dialog.querySelector("[data-close-browser]").addEventListener("click", () => dialog.close());
  for (const type of ["input", "change"])
    search.addEventListener(type, (event) => {
      event.stopPropagation();
      filterCategories(dialog, search, include);
    });

  return (anchor) => {
    search.value = "";
    filterCategories(dialog, search, include);
    dialog.showModal();
    positionBrowser(dialog, anchor);
    search.focus();
  };
}

function bindBrowser(root, dialog, count) {
  const browse = root.querySelector("[data-browse-categories]");

  browse.toggleAttribute("data-wide-overflow", count <= 10);

  const search = dialog.querySelector("[data-category-search]");
  const clear = dialog.querySelector("[data-quote-clear]");

  function update() {
    filterCategories(dialog, search, () => true);
    clear.hidden = !search.value.trim();
  }

  bindQuoteBrowser(dialog, search, update);
  browse.addEventListener("click", () => {
    search.value = "";
    update();
    showQuoteBrowser(dialog, search);
  });
  dialog.addEventListener("close", () => {
    const selected = root.querySelector('[data-inline-categories] [aria-pressed="true"]');

    (browse.checkVisibility() ? browse : selected)?.focus();
  });
}

function markOverflow(inline, capacity, attribute, current) {
  const preview = inline.slice(0, capacity - 1);

  if (!preview.includes(current)) preview[capacity - 2] = current;
  for (const button of inline)
    button.toggleAttribute(attribute, inline.length > capacity && !preview.includes(button));
}

function markChoices(choices, categoryId) {
  for (const choice of choices) {
    const selected = choice.dataset.categoryChoice === categoryId;

    choice.setAttribute("aria-pressed", String(selected));

    const action = choice.querySelector("[data-choice-action]");

    if (action) action.textContent = translate(selected ? "QuoteChosen" : "QuoteChoose");
  }
}

export function bindCategoryPicker(form) {
  const root = form.querySelector("[data-category-picker]");

  if (!root) return;

  const field = root.querySelector("[name=categoryId]");
  const inline = [...root.querySelectorAll("[data-inline-categories] [data-category-choice]")];
  const choices = root.querySelectorAll("[data-category-choice]");
  const dialog = root.querySelector("dialog");

  function select(categoryId) {
    field.value = categoryId;
    markChoices(choices, categoryId);

    const current = inline.find((button) => button.dataset.categoryChoice === categoryId);

    markOverflow(inline, 4, "data-narrow-overflow", current);
    markOverflow(inline, 10, "data-wide-overflow", current);
  }

  const initial = inline.find((button) => button.getAttribute("aria-pressed") === "true");

  select((initial ?? inline[0]).dataset.categoryChoice);
  if (dialog) bindBrowser(root, dialog, inline.length);
  root.addEventListener("click", (event) => {
    const choice = event.target.closest("[data-category-choice]");

    if (!choice) return;
    if (field.value !== choice.dataset.categoryChoice) {
      select(choice.dataset.categoryChoice);
      field.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (dialog?.open) dialog.close();
  });
}
