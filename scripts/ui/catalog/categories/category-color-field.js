import { categoryColor, suggestCategoryColor } from "../../../core/category-color.js";

export function draftColor(entry, entries) {
  return entry.id || entry.color
    ? categoryColor(entry)
    : suggestCategoryColor(entries.filter((row) => row.kind === "category"));
}

export function bindCategoryColor(element) {
  const input = element.querySelector("[data-category-color]");

  if (!input) return;

  const name = element.querySelector('[name="name"]');
  const field = input.closest(".invoices-category-color-field");
  const preview = field.querySelector("output");

  function update() {
    field.style.setProperty("--category-color", input.value);
    field.querySelector("[data-color-value]").textContent = input.value.toUpperCase();
    preview.querySelector("span").textContent = name.value.trim() || preview.dataset.placeholder;
  }

  const image = element.querySelector('[name="image"]');
  const icon = preview.querySelector("img");
  const updateIcon = () => {
    icon.hidden = !image?.value;
    if (image?.value) icon.src = image.value;
  };

  image?.addEventListener("change", updateIcon);
  updateIcon();
  input.addEventListener("input", update);
  name.addEventListener("input", update);
  update();
}
