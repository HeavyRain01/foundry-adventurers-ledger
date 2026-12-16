import { localContext, validLocalName } from "./place-variation-editor.js";
import { bindCardBreadcrumb } from "./card-navigation.js";
import { resolveServiceTerms } from "../catalog/service-terms-core.js";
import { effectiveInputs } from "../catalog/input-overrides-core.js";
import { catalogInputs } from "./service-presentation.js";
import { termNames } from "./catalog-cards.js";
import { translate } from "./dialogs.js";
import { readVariationTerms, variationFields } from "./service-variation-fields.js";
import { serviceTermLabels } from "./services-list.js";
import { bindOverrideParameters } from "./input-suggestion-options.js";

async function inheritedLabels(service, link, variant) {
  const terms = resolveServiceTerms(service.terms, {
    placeTerms: link?.terms,
    variantTerms: variant?.terms,
  });
  const labels = await serviceTermLabels(terms);
  const inherited = (field, termLabel) =>
    translate("PlaceInheritedValue", {
      source:
        (variant?.terms?.[field] && variant.name) ||
        (link?.terms?.[field] && translate("PlaceLinkedServiceTerms")) ||
        service.name,
      value: termLabel || translate("None"),
    });
  return {
    terms,
    image: variant?.image || link?.image || service.image,
    inputs: catalogInputs(effectiveInputs({ service, variant, attachment: link })),
    parameters: inheritedInputs(service, variant, link),
    inputsTitle: translate("CatalogInputsFrom", { name: service.name }),
    description: inherited("source", termNames(terms, "source")),
    price: inherited("price", labels.price.join(translate("PriceSeparator"))),
    rewards: inherited("rewards", labels.rewards.join(translate("PriceSeparator"))),
  };
}

function inheritedInputs(service, variant, placeLink) {
  return effectiveInputs({ service, variant, attachment: placeLink }).map((row) => {
    const matches = (entry) =>
      entry?.terms?.inputs?.some((input) => input.name === row.name && input.type === row.type);
    const sourceName = matches(placeLink)
      ? translate("PlaceLinkedServiceTerms")
      : matches(variant)
        ? variant.name
        : service.name;
    return { ...row, sourceName };
  });
}

export async function createPlaceOverrideEditor(options) {
  const { row, service, variant, entries, form } = options;
  const { attachment, overrides } = row;
  const { local } = options;
  const previous =
    local ?? (variant ? overrides.find(({ variantId }) => variantId === variant.id) : attachment);
  const name = (variant ?? service).name;
  const context = {
    name,
    breadcrumb: options.breadcrumb,
    title: translate("EditNamedVariation", { name }),
    ...(await inheritedLabels(
      service,
      variant || local ? attachment : undefined,
      local ? undefined : variant,
    )),
    ...(local && localContext(local, form, options.breadcrumb)),
  };
  const body = await variationFields(previous ?? {}, entries, true, context, form);
  return bindStage(options, body, previous, name);
}
function bindStage(options, body, previous, name) {
  const { local, entries, row, service, variant, close, apply } = options;
  const parameters = service.parameters ?? [];
  bindOverrideParameters(body, parameters);
  const read = (invalid) => readVariationTerms(body, parameters, invalid);
  bindRecovery(body, read);
  const stage = () => {
    if (local && !validLocalName(body, entries, row, local)) return false;
    const terms = read((field) => invalidOverride(body, field));
    if (!terms) return false;
    const image = body.querySelector('[name="variationImage"]').value;
    if (local)
      apply({
        local: true,
        id: local.id,
        variantId: local.variantId,
        name: body.querySelector('[name="variationName"]').value.trim(),
        image,
        terms,
      });
    else apply({ ...previous, ...(variant && { name, variantId: variant.id }), image, terms });
    return true;
  };
  body.querySelector("[data-variation-cancel]").addEventListener("click", close);
  bindCardBreadcrumb(body, options.navigation);
  return { body, stage };
}

function invalidOverride(body, field) {
  const error = body.querySelector("[data-variation-error]");
  error.textContent = translate("PlaceInvalidOverride");
  error.hidden = false;
  const section = body.querySelector('[data-variation-custom="' + field + '"]');
  const invalid =
    section?.querySelector("input:invalid, select:invalid") ??
    section?.querySelector("[contenteditable=true], input:not([type=hidden]), select, button");
  error.tabIndex = -1;
  (invalid ?? error).focus();
  return false;
}

function bindRecovery(body, read) {
  const recover = () => {
    const error = body.querySelector("[data-variation-error]");
    if (!error.hidden && read()) error.hidden = true;
  };
  body.addEventListener("input", recover);
  body.addEventListener("change", recover);
}
