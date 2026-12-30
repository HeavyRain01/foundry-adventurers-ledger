import { catalogLabel } from "../../catalog/catalog-editor-context.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";
import { overrideSummary } from "../../catalog/services/service-presentation.js";

export function variationChoices(entries) {
  const variants = entries.filter((entry) => entry.kind === "variant");
  const links = new Map(
    entries.filter((entry) => entry.kind === "attachment").map((entry) => [entry.id, entry]),
  );
  const overrides = entries.filter((entry) => entry.kind === "placeVariant");
  const contexts = new Map();

  for (const record of overrides) {
    if (!contexts.has(record.variantId)) contexts.set(record.variantId, {});
    contexts.get(record.variantId)[record.attachmentId] = record.excluded
      ? false
      : record.local
        ? translate("PlaceOnly")
        : overrideSummary(record);
  }

  const local = overrides
    .filter((record) => record.local && links.has(record.attachmentId))
    .map((record) => ({
      ...record,
      id: record.variantId,
      serviceId: links.get(record.attachmentId).serviceId,
    }));

  return [...variants, ...local].map((variation) => ({
    ...variation,
    label: catalogLabel(variation),
    contexts: JSON.stringify(contexts.get(variation.id) ?? {}),
  }));
}

export function filterVariations(form, initial, missingPlace = false) {
  const { serviceId, attachmentId, variantId } = form.elements;
  const link = attachmentId.value;
  const option = initial
    ? Array.from(variantId.options).find((choice) => choice.value === initial)
    : variantId.selectedOptions[0];

  for (const choice of Array.from(variantId.options).slice(1)) {
    const { serviceId: owner, attachment, contexts } = choice.dataset;
    const context = JSON.parse(contexts)[link];

    choice.disabled = choice.hidden =
      owner !== serviceId.value || Boolean(attachment && attachment !== link) || context === false;
    choice.dataset.context =
      context || (link ? translate("CatalogInheritsAll") : translate("PlaceServiceVariation"));
  }
  variantId.options[0].dataset.context = link
    ? attachmentId.selectedOptions[0].dataset.name
    : translate("QuoteDirect");
  if (!missingPlace && initial && option && !option.disabled) variantId.value = initial;
  else if (missingPlace || initial || option?.disabled) {
    variantId.selectedIndex = -1;
    variantId.dataset.unavailable = translate("PlaceUnavailable", {
      name: missingPlace
        ? translate("CatalogPlace")
        : option?.dataset.name || translate("CatalogVariant"),
    });
  }
  showRecovery(form);
}

function showRecovery(form) {
  const message = form.elements.variantId.dataset.unavailable;

  for (const notice of form.querySelectorAll("[data-variant-recovery]")) {
    notice.hidden = !message;
    notice.textContent = message || "";
  }
}

export function bindVariations(form) {
  const { variantId, attachmentId } = form.elements;

  attachmentId.addEventListener("change", () => filterVariations(form));
  variantId.addEventListener("change", () => {
    delete variantId.dataset.unavailable;
    showRecovery(form);
  });
}
