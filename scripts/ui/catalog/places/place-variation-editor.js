import {
  copyVariation,
  uniqueVariation,
} from "../../../domains/catalog/places/place-variations-core.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

export function localDraft(row, variant, action) {
  if (action === "copy")
    return {
      ...copyVariation(row, variant),
      local: true,
      variantId: foundry.utils.randomID(),
      copyOf: variant.name,
    };
  if (action === "add")
    return { local: true, name: "", variantId: foundry.utils.randomID(), terms: {} };

  return row.overrides.find((record) => record.local && record.variantId === variant?.id);
}

export function localContext(local, form, breadcrumb) {
  const name = form.elements.namedItem("name").value.trim() || translate("CatalogPlace");
  const title = translate(
    local.copyOf
      ? "PlaceCopyTitle"
      : local.id || local.name
        ? "VariationEdit"
        : "PlaceNewVariation",
  );

  return {
    local: true,
    title,
    breadcrumb: { ...breadcrumb, current: title },
    headline: local.copyOf
      ? translate("PlaceCopyOf", { name: local.copyOf })
      : translate("PlaceAt", { name }),
    hint: translate(local.copyOf ? "PlaceIndependent" : "PlaceDefaultTerms"),
  };
}

export function validLocalName(body, entries, row, local) {
  const input = body.querySelector('[name="variationName"]');
  const name = input.value.trim();

  if (name && uniqueVariation(entries, row, local.variantId, name)) return true;

  const error = body.querySelector("[data-place-name-error]");

  error.textContent = translate(name ? "PlaceNameConflict" : "CatalogNameRequired");
  error.hidden = false;
  input.setAttribute("aria-invalid", "true");
  input.focus();
  input.addEventListener(
    "input",
    () => {
      error.hidden = true;
      input.removeAttribute("aria-invalid");
    },
    { once: true },
  );

  return false;
}
