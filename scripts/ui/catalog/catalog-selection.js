import {
  variationChoices,
  filterVariations,
  bindVariations,
} from "../compose/quotes/quote-variations.js";
import { tableName } from "../blocks/table-reference/table-reference.js";
import { categoryIds } from "../../domains/catalog/categories/categories-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { catalogLabel } from "./catalog-editor-context.js";

function quoteParameter(parameter) {
  return {
    ...parameter,
    tableName: tableName(parameter.tableId) ?? translate("Unavailable"),
  };
}

function inputField(input) {
  return {
    ...input,
    isItem: input.type === "item",
    isNumber: input.type === "number",
    isInline: input.type === "inlineRoll",
  };
}

function attachmentChoices(entries) {
  const places = new Map(
    entries.filter((entry) => entry.kind === "place").map((place) => [place.id, place]),
  );

  return entries
    .filter((entry) => entry.kind === "attachment")
    .flatMap((entry) => {
      const place = places.get(entry.placeId);

      return place
        ? [{ ...entry, name: place.name, image: place.image, label: catalogLabel(place) }]
        : [];
    });
}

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
      .map((entry) => ({
        ...entry,
        label: catalogLabel(entry),
        parameters: (entry.parameters ?? [])
          .filter(({ type }) => type !== "rollTable")
          .map(inputField),
        tables: (entry.parameters ?? [])
          .filter(({ type }) => type === "rollTable")
          .map(quoteParameter),
      })),
    attachments: attachmentChoices(entries),
    variants: variationChoices(entries),
  };
}

function selectPlace(place, placeId) {
  if (!placeId) return;

  const match = Array.from(place.options).find(
    (option) => !option.disabled && option.dataset.placeId === placeId,
  );

  if (match) place.value = match.value;
}

export function bindSelection(element, initial = {}) {
  const service = element.querySelector('[name="serviceId"]');
  const relatives = element.querySelectorAll('[name="attachmentId"], [name="variantId"]');
  const inputs = element.querySelectorAll("[data-service-inputs]");
  const sync = () => {
    for (const select of relatives) {
      select.selectedIndex = 0;
      select.closest("label").hidden = !service.value;
      for (const option of Array.from(select.options).slice(1))
        option.hidden = option.disabled = option.dataset.serviceId !== service.value;
    }
    selectPlace(relatives[0], initial.placeId);
    delete relatives[1].dataset.unavailable;
    filterVariations(element);
    for (const fieldset of inputs)
      fieldset.hidden = fieldset.disabled = fieldset.dataset.serviceInputs !== service.value;
  };

  if (initial.serviceId) service.value = initial.serviceId;
  else if (initial.placeId && service.options.length === 2) service.selectedIndex = 1;
  service.addEventListener("change", sync);
  sync();
  selectRelated([relatives[0]], initial);

  const missing = initial.attachmentId && !relatives[0].value;

  filterVariations(element, initial.variantId, missing);
  bindVariations(element);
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
