import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";
import { composerError, quoteErrorField, updateDeliveryButton } from "../composer-validation.js";

function blocked(form) {
  return (
    (!form.closest("[data-shared-mode]") && !!form.querySelector("[data-loot-invalid]")) ||
    !!form.querySelector(
      "[data-table-lookup], [data-description-editing]:not([hidden]), [data-custom-table-result]:not([hidden]) [data-quote-table]:not([data-draw-status=ready])",
    )
  );
}

function setAvailability(button, save, form) {
  button.disabled = blocked(form);
  updateDeliveryButton(form, save, button.disabled);
}

export function bindCustomPreview(root, preview, readForm, state) {
  const { saveButton, validate } = state;
  const button = root.querySelector("[data-custom-preview]");
  const form = button.form;
  let snapshot;
  let revision = 0;
  const invalidate = () => {
    revision++;
    snapshot = undefined;
    validate(false);
    setAvailability(button, saveButton, form);
  };

  async function show(direct = false) {
    if (blocked(form) || !validate()) return;

    const attempt = ++revision;
    const quote = await preview(readForm(form));

    if (attempt !== revision || !form.isConnected) return;
    snapshot = quote.snapshot;
    if (quote.error)
      composerError(form, translate(quote.error), quoteErrorField(form, quote.error));
    if (snapshot) return state.review(direct);
  }

  state.preview = () => show();
  form.addEventListener("input", invalidate);
  form.addEventListener("change", invalidate);
  saveButton?.addEventListener("click", () => observe(show(true)));
  button.addEventListener("click", () => observe(show()));
  invalidate();

  return () => snapshot;
}
