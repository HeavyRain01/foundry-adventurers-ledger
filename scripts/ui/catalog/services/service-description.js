import { bindServiceTable } from "./service-inputs.js";

export function bindServiceDescription(root, cleanup) {
  const section = root.querySelector("[data-service-description]");

  if (!section) return;

  const preview = section.querySelector("[data-description-preview]");
  const content = preview.firstElementChild;
  const button = section.querySelector("[data-description-toggle]");

  preview.id = foundry.utils.randomID();
  button.setAttribute("aria-controls", preview.id);

  let expanded = false;
  const update = () => {
    section.classList.remove("invoices-service-description--expanded");

    const overflows = content.scrollHeight > content.clientHeight + 1;

    if (!overflows) expanded = false;
    section.classList.toggle("invoices-service-description--expanded", expanded);
    button.hidden = !overflows;
    button.setAttribute("aria-expanded", String(expanded));
    button.children[0].hidden = expanded;
    button.children[1].hidden = !expanded;

    const bottom = preview.getBoundingClientRect().bottom;

    for (const link of content.querySelectorAll("a, button"))
      link.inert = !expanded && overflows && link.getBoundingClientRect().bottom > bottom + 1;
  };

  button.addEventListener("click", () => {
    expanded = !expanded;
    update();
  });

  const observer = new ResizeObserver(update);

  observer.observe(content);
  cleanup.push(() => observer.disconnect());
}

export function bindDescriptionSource(element) {
  const table = element.querySelector('[data-service-table-drop] [name="tableId"]');

  if (table) bindServiceTable(table.parentElement);

  const source = element.querySelector('[name="sourceType"]');

  if (!source) return;

  const sourceFields = element.querySelectorAll("[data-description-source]");
  const syncSource = () => {
    for (const field of sourceFields)
      field.hidden = field.dataset.descriptionSource !== source.value;
  };

  source.addEventListener("change", syncSource);
  syncSource();
}
