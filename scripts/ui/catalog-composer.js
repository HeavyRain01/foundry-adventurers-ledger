import { bindSelection, catalogOptions } from "./catalog-selection.js";
import { bindQuotePicker } from "./quote-picker.js";
import { bindQuoteDraws, quoteDraws } from "./quote-table-inputs.js";
import { bindQuoteTerms } from "./quote-terms.js";
import { bindComposer, invoiceTerms } from "./composer.js";
import { observe, reportError, translate } from "./dialogs.js";
import { readDescription } from "./descriptions.js";
import { recipientOptions, recipientReady } from "./recipient-picker.js";

function formData(form) {
  const values = new FormData(form);
  const fields = invoiceTerms(form);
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
  targets.preview.disabled = busy || !service.value || !!blocked;
  if (saveButton)
    saveButton.disabled = targets.preview.disabled || !form.elements.namedItem("actorId")?.value;
  targets.reroll.hidden = !quote?.canReroll;
  targets.reroll.disabled = busy || !quote?.canReroll;
}

function resetPreview(state) {
  state.revision++;
  state.quote = null;
  state.targets.result.hidden = true;
  state.targets.result.textContent = "";
  updateControls(state);
}

async function previewQuote(state, service, form) {
  if (state.busy || !recipientReady(form)) return;
  for (const field of state.fields.querySelectorAll("select, input")) {
    if (!field.reportValidity()) return;
  }
  const attempt = state.revision;
  const formValues = formData(form);
  const current = () => attempt === state.revision && form.isConnected;
  state.busy = true;
  updateControls(state);
  try {
    const prepared = await service.preview(formValues.fields, formValues.inputs, formValues.draws);
    if (!current()) return;
    state.targets.result.hidden = !prepared.error;
    state.targets.result.textContent = prepared.error ? translate(prepared.error) : "";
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
  if (state.quote && form.isConnected)
    form.dispatchEvent(
      new CustomEvent("invoicesReview", {
        detail: { direct: button === state.saveButton },
      }),
    );
}

export function bindCatalogQuote(element, state, service, recipients) {
  const fields = element.querySelector("[data-compose-fields]") ?? element;
  bindComposer(fields, state.saved);
  bindSelection(element, state.initial);
  bindQuotePicker(element);
  bindQuoteDraws(element, service, state.saved);
  bindQuoteTerms(element, service);
  const targets = previewControls(element);
  state.targets = targets;
  state.fields = fields;
  const form = targets.preview.form;
  state.form = form;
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
  if (!roles.recipients.length) return { error: "NoEligibleActors" };
  return { ...roles, ...options, catalogMode: true };
}
