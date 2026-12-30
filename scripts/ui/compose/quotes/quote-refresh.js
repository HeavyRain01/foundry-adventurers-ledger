import { customTableDraft } from "./custom-table.js";
import { invoiceTerms } from "../composer.js";
import { readDescription } from "../../blocks/rich-description/descriptions.js";
import { quoteDraws } from "./quote-table-inputs.js";
import { observe } from "../../../infrastructure/foundry/client-messages.js";

const sources = new WeakMap();

export function hasQuoteEdits(form, key) {
  if (!sources.has(form)) return false;

  const { presets } = sources.get(form);
  const adjustments = editedAdjustments(invoiceTerms(form), presets);

  if (Object.values(adjustments).some((side) => Object.keys(side).length)) return true;
  if (form.querySelector("[data-restore-terms]:not([hidden]), [data-percent]:invalid")) return true;
  if (
    form.dataset.descriptionEdited ||
    form.querySelector("[data-description-editing]:not([hidden])")
  )
    return true;

  const { title, serviceId, image } = form.elements;

  if (title.value !== serviceId.selectedOptions[0]?.dataset.name || image?.value) return true;
  if (form.dataset.manualDraw) return true;

  const inputs = form.querySelectorAll('[data-service-inputs]:not(:disabled) [name^="input."]');

  return Array.from(inputs).some(
    (input) => (key === "serviceId" || input.matches("select")) && input.value !== "",
  );
}

export function rememberQuote(form, terms, presets, copiedRolls) {
  sources.set(form, { terms, presets, copiedRolls });
}

export function copiedRollsFor(form) {
  return sources.get(form)?.copiedRolls;
}

function editedAdjustments(fields, presets) {
  const changes = {};

  for (const [side, inputValue] of Object.entries(fields.adjustments ?? {})) {
    const base = presets[side];
    const edits = {};

    if (inputValue.percent !== (base?.percent ?? 0)) edits.percent = inputValue.percent;
    if (inputValue.items !== Boolean(base?.items)) edits.items = inputValue.items;
    changes[side] = edits;
  }

  return changes;
}

function readEdits(form) {
  const { terms, presets } = sources.get(form);
  const fields = invoiceTerms(form);
  const { title, serviceId, image } = form.elements;

  return {
    ...fields,
    changeOverride: form.hasAttribute("data-change-override"),
    refresh: true,
    copiedRolls: sources.get(form).copiedRolls,
    image: image?.value,
    title: title.value === serviceId.selectedOptions[0]?.dataset.name ? undefined : title.value,
    ...(form.dataset.descriptionEdited && readDescription(form)),
    inputs: Object.fromEntries(
      [...new FormData(form)]
        .filter(([name]) => name.startsWith("input."))
        .map(([name, inputValue]) => [name.slice(6), inputValue]),
    ),
    tableDraws: quoteDraws(form),
    manualDraw: form.dataset.manualDraw,
    adjustments: editedAdjustments(fields, presets),
    previous: terms,
    draft: form.dataset.draft,
  };
}

export function restoreEdits(form, edits) {
  if (!edits?.refresh) return;
  if (edits.categoryId) {
    const choices = form.querySelectorAll("[data-inline-categories] [data-category-choice]");

    Array.from(choices)
      .find((button) => button.dataset.categoryChoice === edits.categoryId)
      ?.click();
  }
  if (edits.title !== undefined) form.elements.title.value = edits.title;
  if (edits.descriptionEdited) {
    const field = form.querySelector("textarea[name=description]");

    field.value = edits.description;
    field.dataset.descriptionFormat = edits.descriptionFormat ?? "";
    form.dataset.descriptionEdited = "true";
  }
  for (const field of form.querySelectorAll("[data-service-inputs]:not(:disabled) [name]")) {
    const inputValue = edits.inputs[field.name.slice(6)];

    if (inputValue !== undefined) field.value = inputValue;
  }
  if (edits.manualDraw) form.dataset.manualDraw = edits.manualDraw;
  if (edits.draft) form.dataset.draft = edits.draft;
  form.dispatchEvent(new Event("input"));
}

function currentSelection(form) {
  const { serviceId, attachmentId, variantId } = form.elements;

  return {
    serviceId: serviceId.value,
    attachmentId: attachmentId.value,
    variantId: variantId.value,
    edits: sources.has(form) ? readEdits(form) : undefined,
  };
}

function customSelection(form) {
  return {
    edits: {
      ...Object.fromEntries(new FormData(form)),
      ...readDescription(form),
      ...invoiceTerms(form),
      changeOverride: form.hasAttribute("data-change-override"),
      ...customTableDraft(form),
      refresh: true,
      draft: form.dataset.draft,
    },
  };
}

export function bindQuoteRefresh(host, replace) {
  host.addEventListener("invoicesRefresh", () => {
    const form = host.querySelector("[data-transaction-fields] form");

    if (!form) return observe(replace());

    const pending = form.querySelector(
      "[data-description-editing]:not([hidden]), [data-percent]:invalid, [data-draw-status=drawing]",
    );

    if (pending) {
      pending.focus();
      pending.scrollIntoView({ block: "nearest" });

      return;
    }
    if (!form.elements.serviceId) return observe(replace(customSelection(form), form));
    if (form.elements.variantId.dataset.unavailable) return;
    observe(replace(currentSelection(form), form));
  });
}
