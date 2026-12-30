import { bindPicker, localExtras } from "../../currencies/currency-picker.js";
import { bindOverrideParameters } from "../../blocks/suggestions/input-suggestion-options.js";
import { catalogRewards } from "../../blocks/term-editor/catalog-rewards.js";
import { parseParameters, parseTerms } from "../../../domains/catalog/catalog-terms-core.js";
import { variationInheritance } from "./variation-inheritance.js";
import { editorContext } from "../catalog-editor-context.js";
import {
  bindCatalogPrices,
  selectedCatalogPrices,
} from "../../blocks/term-editor/catalog-prices.js";
import { bindDescriptions, readDescription } from "../../blocks/rich-description/descriptions.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";
import { bindRewards } from "../../blocks/term-editor/reward-lines.js";
import { parameterRows } from "./service-inputs.js";
import { bindImage } from "./service-media.js";
import { bindInputOverrides, overrideFields, readInputOverrides } from "./input-overrides.js";
import { renderDialogContent } from "../../templates/dom.js";

function selection(terms, field) {
  if (!Object.hasOwn(terms, field)) return "inherit";

  return Array.isArray(terms[field]) && !terms[field].length ? "none" : "custom";
}

export function variationSummary({ terms = {} }) {
  return [
    translate(terms.source ? "VariationCustomDescription" : "VariationInheritDescription"),
    translate(
      {
        inherit: "VariationInheritPrice",
        none: "VariationNoPrice",
        custom: "VariationCustomPrice",
      }[selection(terms, "price")],
    ),
    translate(
      {
        inherit: "VariationInheritRewards",
        none: "VariationNoRewards",
        custom: "VariationCustomRewards",
      }[selection(terms, "rewards")],
    ),
  ].join(translate("VariationSummarySeparator"));
}

function bindModes(editor, terms, showInherited) {
  for (const select of editor.querySelectorAll("[data-variation-mode]")) {
    const field = select.dataset.variationMode;
    const custom = editor.querySelector(`[data-variation-custom="${field}"]`);
    const inherited = editor.querySelector(`[data-variation-inherit="${field}"]`);
    const restore = select
      .closest("label")
      .parentElement.querySelector(`[data-restore-inheritance="${field}"]`);
    const sync = () => {
      custom.hidden = select.value !== "custom";
      if (custom instanceof HTMLFieldSetElement) custom.disabled = custom.hidden;
      inherited.hidden = !showInherited && select.value !== "inherit";
      if (restore) restore.hidden = select.value === "inherit";
    };

    select.value = selection(terms, field === "description" ? "source" : field);
    select.addEventListener("change", sync);
    restore?.addEventListener("click", () => {
      select.value = "inherit";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      select.focus();
    });
    sync();
  }
}

function variationBreadcrumb(entry, form, current) {
  const name = form?.elements.namedItem("name")?.value.trim() || translate("CatalogService");
  const ancestors = [{ id: entry.serviceId ?? "service", name }];

  if (entry.name) ancestors.push({ id: entry.id ?? "variation", name: entry.name });

  return { collection: translate("ServiceListTitle"), ancestors, current };
}

export async function variationFields(entry, entries, editing, placeOverride, parentForm) {
  const { terms = {} } = entry;
  const inherited = placeOverride ?? (parentForm && (await variationInheritance(parentForm)));
  const values = { ...inherited?.terms, ...terms };
  const context = editorContext({ ...entry, terms: values, kind: "service" }, entries);
  const defaultTitle = translate(editing ? "VariationEdit" : "ServiceAddVariation");
  const editor = await renderDialogContent("service-variation-editor", {
    ...context,
    editing,
    variationPrice: true,
    showVariationName: !placeOverride || placeOverride.local,
    placeOverride,
    inherited,
    inputs: inherited?.inputs,
    overrideInputs: overrideFields(inherited?.parameters ?? [], terms.inputs),
    inputsTitle: inherited?.inputsTitle,
    recordTitle: placeOverride?.title ?? defaultTitle,
    recordSubmit: translate("RecordSaveChanges"),
    variationBreadcrumb:
      placeOverride?.breadcrumb ?? variationBreadcrumb(entry, parentForm, defaultTitle),
  });

  return bindFields(editor, { terms, values, inherited, placeOverride });
}

function bindFields(editor, { terms, values, inherited, placeOverride }) {
  bindImage(editor.querySelector("[data-variation-media]"), "variationImage");
  bindDescriptions(editor);
  bindInputOverrides(editor);
  bindCatalogPrices(editor, values.price);
  bindRewards(editor, values.rewards);
  if (!placeOverride && inherited) bindOverrideParameters(editor, inherited.parameters);
  bindModes(editor, terms, Boolean(inherited));
  bindPicker(editor, terms, inherited?.terms?.extraCurrencies, "Variation");

  return editor;
}

function variationSource(editor, custom) {
  const table = editor.querySelector("[data-variation-table]");

  return {
    sourceType: custom ? (table ? "table" : "text") : "",
    tableId: table?.value,
    ...readDescription(editor, "variationDescription"),
  };
}

export function readVariationTerms(editor, parameters, invalid = () => {}) {
  const mode = (field) => editor.querySelector(`[data-variation-mode="${field}"]`).value;
  const source = variationSource(editor, mode("description") === "custom");
  const price = mode("price") === "custom" ? selectedCatalogPrices(editor) : [];
  const terms = parseTerms(
    { ...source, clearPrice: mode("price") === "none" },
    price,
    parameters,
    false,
  );

  if (!terms || (mode("price") === "custom" && !price.length)) {
    invalid(!parseTerms(source, [], parameters, false) ? "description" : "price");

    return null;
  }

  const rewards = readVariationRewards(editor, mode("rewards"), parameters);

  if (rewards === null) {
    if (!editor.querySelector("[data-rewards] [aria-invalid=true]")) invalid("rewards");

    return null;
  }
  Object.assign(terms, localExtras(editor));
  if (rewards) terms.rewards = rewards;

  const inputs = readInputOverrides(editor);

  if (!inputs) {
    invalid("inputs");

    return null;
  }
  if (inputs.length) terms.inputs = inputs;

  return terms;
}

function readVariationRewards(editor, mode, parameters) {
  if (mode === "inherit") return undefined;
  if (mode === "none") return [];

  const rewards = catalogRewards(editor, parameters);

  return rewards?.length ? rewards : null;
}

export function readVariation(editor, entry) {
  const name = editor.querySelector('[name="variationName"]').value.trim();

  for (const field of editor.querySelectorAll("[aria-invalid]"))
    field.removeAttribute("aria-invalid");
  if (!name) {
    editor.querySelector('[name="variationName"]').setAttribute("aria-invalid", "true");

    return { error: "CatalogNameRequired" };
  }

  const parameters = parseParameters(parameterRows(new FormData(editor.closest("form")))) ?? [];
  const terms = readVariationTerms(editor, parameters, (field) =>
    editor
      .querySelector(
        `[data-variation-custom="${field}"] :is(input:not([type=hidden]),select,[contenteditable=true],button)`,
      )
      ?.setAttribute("aria-invalid", "true"),
  );

  if (!terms) return { error: "VariationInvalidTerms" };

  return { ...entry, name, image: editor.querySelector('[name="variationImage"]').value, terms };
}
