import { copiedRollsFor } from "./quotes/quote-refresh.js";
import { recheckQuoteItems } from "./quotes/quote-item-input.js";
import { bindSelection, catalogOptions } from "../catalog/catalog-selection.js";
import { bindQuotePicker } from "./quotes/quote-picker.js";
import { bindQuoteDraws, quoteDraws } from "./quotes/quote-table-inputs.js";
import { bindQuoteTerms } from "./quotes/quote-terms.js";
import { bindComposer, invoiceTerms } from "./composer.js";
import { observe, reportError, translate } from "../../infrastructure/foundry/client-messages.js";
import { readDescription } from "../blocks/rich-description/descriptions.js";
import { recipientOptions } from "./recipients/recipient-picker.js";
import { composerError, quoteErrorField, updateDeliveryButton } from "./composer-validation.js";

function formData(form) {
  const values = new FormData(form);
  const fields = invoiceTerms(form);

  if (values.get("image")) fields.image = values.get("image");
  if (values.has("title")) {
    fields.title =
      values.get("title").trim() || form.elements.serviceId.selectedOptions[0]?.dataset.name;
    if (form.dataset.descriptionEdited) {
      const { description, descriptionFormat } = readDescription(form);

      fields.descriptionOverride = { text: description, format: descriptionFormat };
    }
  }
  for (const key of ["actorId", "recipientId", "serviceId", "attachmentId", "variantId"])
    fields[key] = values.get(key);

  const inputs = [];

  for (const [key, fieldValue] of values)
    if (key.startsWith("input.")) inputs.push([key.slice(6), fieldValue]);

  return { fields, inputs: Object.fromEntries(inputs), draws: quoteDraws(form) };
}

function previewControls(element) {
  return {
    preview: element.querySelector("[data-catalog-preview]"),
    reroll: element.querySelector("[data-catalog-reroll]"),
    result: element.querySelector("[data-catalog-result]"),
  };
}

function updateControls({ targets, quote, busy, saveButton, form }) {
  const service = form.elements.namedItem("serviceId");
  const blocked = form.querySelector(
    "[data-description-editing]:not([hidden]), [data-service-inputs]:not(:disabled) [data-quote-table]:not([data-draw-status=ready])",
  );

  targets.preview.disabled =
    busy ||
    (!form.closest("[data-shared-mode]") &&
      !!form.querySelector(
        "[data-adjustment-blocked], [data-percent]:invalid, [data-loot-invalid]",
      )) ||
    !service.value ||
    !!blocked ||
    Boolean(form.elements.variantId.dataset.unavailable);
  updateDeliveryButton(form, saveButton, targets.preview.disabled);
  targets.reroll.hidden = !quote?.canReroll;
  targets.reroll.disabled = busy || !quote?.canReroll;
}

function resetPreview(state) {
  state.revision++;
  state.quote = null;
  state.validate(false);
  updateControls(state);
}

async function previewQuote(state, service, form) {
  if (state.busy || form.querySelector(".invoices-transaction-terms").inert || !state.validate())
    return;

  const attempt = state.revision;
  const formValues = formData(form);
  const current = () => attempt === state.revision && form.isConnected;

  state.busy = true;
  updateControls(state);
  try {
    const fields = { ...formValues.fields, copiedRolls: copiedRollsFor(form) };
    const prepared = await service.preview(fields, formValues.inputs, formValues.draws);

    if (!current()) return;
    if (prepared.error === "ItemInputUnavailable") await recheckQuoteItems(form);
    if (!current()) return;
    if (prepared.error)
      composerError(form, translate(prepared.error), quoteErrorField(form, prepared.error));
    state.quote = prepared.error ? null : { ...prepared, form: JSON.stringify(formValues) };
  } catch (error) {
    if (current()) resetPreview(state);
    reportError(error);
  } finally {
    state.busy = false;
    updateControls(state);
  }
}

function currentQuote(state, service, form) {
  const { quote } = state;

  if (state.busy || quote?.form !== JSON.stringify(formData(form))) return null;
  if (service.isCurrent(quote)) return quote;
  resetPreview(state);
  ui.notifications.warn(translate("CatalogPreviewChanged"));

  return null;
}

async function reviewOrPreview(state, service, form, button) {
  if (state.busy || state.targets.preview.disabled) return;
  if (!state.quote || button === state.targets.reroll) await previewQuote(state, service, form);
  if (state.quote && form.isConnected) return state.review(button === state.saveButton);
}

export function bindCatalogQuote(element, state, service, recipients) {
  const fields = element.querySelector("[data-compose-fields]") ?? element;

  bindComposer(fields, state.saved);
  bindSelection(element, state.initial);
  bindQuotePicker(element);
  bindQuoteDraws(element, service, state.saved);
  bindQuoteTerms(element, service, state.saved);

  const targets = previewControls(element);

  state.targets = targets;
  state.fields = fields;

  const form = targets.preview.form;

  state.form = form;
  state.preview = () => reviewOrPreview(state, service, form, targets.preview);
  form.addEventListener("adjustmentValidation", () => updateControls(state));

  const invalidate = () => resetPreview(state);

  fields.addEventListener("input", invalidate);
  fields.addEventListener("change", invalidate);
  for (const button of [targets.preview, targets.reroll, state.saveButton])
    button?.addEventListener("click", () => observe(reviewOrPreview(state, service, form, button)));
  resetPreview(state);

  return { additional: recipients, current: () => currentQuote(state, service, form) };
}

export function serviceOptions(catalog, selection) {
  const options = catalogOptions(catalog.list(), selection);

  if (!options.services.length) return { error: "CatalogNoServices" };

  const roles = recipientOptions();

  return { ...roles, ...options, catalogMode: true };
}
