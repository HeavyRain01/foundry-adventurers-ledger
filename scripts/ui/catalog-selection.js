import { categoryIds } from "../catalog/catalog-core.js";
import { catalogLabel } from "./catalog-editor-context.js";

export function catalogOptions(entries, selection = {}) {
  const { categoryId, placeId } = selection;
  const offered = entries.filter(
    (entry) => entry.kind === "attachment" && entry.placeId === placeId,
  );
  return {
    services: entries
      .filter(
        (entry) =>
          entry.kind === "service" &&
          !entry.archived &&
          (!categoryId || categoryIds(entry).includes(categoryId)) &&
          (!placeId || offered.some((attachment) => attachment.serviceId === entry.id)),
      )
      .map((entry) => ({ ...entry, label: catalogLabel(entry) })),
    attachments: entries
      .filter((entry) => entry.kind === "attachment")
      .flatMap((entry) => {
        const place = entries.find((place) => place.id === entry.placeId);
        return place ? [{ ...entry, label: catalogLabel(place) }] : [];
      }),
    variants: entries
      .filter((entry) => entry.kind === "variant")
      .map((entry) => ({ ...entry, label: catalogLabel(entry) })),
  };
}

export function bindSelection(element, initial = {}) {
  const service = element.querySelector('[name="serviceId"]');
  const relatives = element.querySelectorAll('[name="attachmentId"], [name="variantId"]');
  const inputs = element.querySelectorAll("[data-service-inputs]");
  const sync = () => {
    for (const select of relatives) {
      select.selectedIndex = 0;
      for (const option of Array.from(select.options).slice(1))
        option.hidden = option.disabled = option.dataset.serviceId !== service.value;
    }
    if (initial.placeId) {
      const place = relatives[0];
      const match = Array.from(place.options).find(
        (option) => !option.disabled && option.dataset.placeId === initial.placeId,
      );
      if (match) place.value = match.value;
    }
    for (const fieldset of inputs)
      fieldset.hidden = fieldset.disabled = fieldset.dataset.serviceInputs !== service.value;
  };
  if (initial.serviceId) service.value = initial.serviceId;
  else if (initial.placeId && service.options.length === 2) service.selectedIndex = 1;
  service.addEventListener("change", sync);
  sync();
  selectRelated(relatives, initial);
}

function selectRelated(relatives, initial) {
  for (const select of relatives) {
    const selectionId = initial[select.name];
    if (
      selectionId &&
      Array.from(select.options).some((option) => option.value === selectionId && !option.disabled)
    )
      select.value = selectionId;
  }
}
