import { observe, translate } from "./dialogs.js";
import { recipientReady } from "./recipient-picker.js";
import {
  checkComposerFields,
  clearComposerError,
  composerError,
  quoteErrorField,
  updateDeliveryButton,
} from "./composer-validation.js";

function blocked(form) {
  return !!form.querySelector(
    "[data-table-lookup], [data-description-editing]:not([hidden]), [data-custom-table-result]:not([hidden]) [data-quote-table]:not([data-draw-status=ready])",
  );
}

function setAvailability(button, save, form) {
  button.disabled = blocked(form);
  updateDeliveryButton(form, save, button.disabled);
}

function missingTable(form) {
  if (
    !form.querySelector("textarea[name=description]").value.includes("{{rollTable}}") ||
    form.querySelector("[data-custom-table-result]:not([hidden])")
  )
    return false;
  composerError(
    form,
    translate("QuoteTableMissing"),
    form.querySelector("[data-custom-table-slot]"),
  );
  return true;
}

function readyToReview(form) {
  return !blocked(form) && recipientReady(form) && checkComposerFields(form) && !missingTable(form);
}

export function bindCustomPreview(root, preview, readForm, saveButton) {
  const button = root.querySelector("[data-custom-preview]");
  const form = button.form;
  let snapshot;
  let revision = 0;
  const invalidate = () => {
    revision++;
    snapshot = undefined;
    clearComposerError(form);
    setAvailability(button, saveButton, form);
  };
  async function show(direct = false) {
    if (!readyToReview(form)) return;
    const attempt = ++revision;
    const quote = await preview(readForm(form));
    if (attempt !== revision || !form.isConnected) return;
    snapshot = quote.snapshot;
    if (quote.error)
      composerError(form, translate(quote.error), quoteErrorField(form, quote.error));
    if (snapshot) form.dispatchEvent(new CustomEvent("invoicesReview", { detail: { direct } }));
  }
  form.addEventListener("input", invalidate);
  form.addEventListener("change", invalidate);
  saveButton?.addEventListener("click", () => observe(show(true)));
  button.addEventListener("click", () => observe(show()));
  invalidate();
  return () => snapshot;
}
