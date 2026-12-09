import { observe, translate } from "./dialogs.js";
import { recipientReady } from "./recipient-picker.js";

function blocked(form) {
  return !!form.querySelector(
    "[data-table-lookup], [data-description-editing]:not([hidden]), [data-custom-table-result]:not([hidden]) [data-quote-table]:not([data-draw-status=ready])",
  );
}

function setAvailability(button, save, form) {
  button.disabled = blocked(form);
  if (save) save.disabled = button.disabled || !form.elements.namedItem("actorId")?.value;
}

function missingTable(form, target) {
  if (
    !form.querySelector("textarea[name=description]").value.includes("{{rollTable}}") ||
    form.querySelector("[data-custom-table-result]:not([hidden])")
  )
    return false;
  target.hidden = false;
  target.textContent = translate("QuoteTableMissing");
  return true;
}

function readyToReview(form, target) {
  return (
    !blocked(form) && recipientReady(form) && form.reportValidity() && !missingTable(form, target)
  );
}

export function bindCustomPreview(root, preview, readForm, saveButton) {
  const button = root.querySelector("[data-custom-preview]");
  const target = root.querySelector("[data-custom-result]");
  const form = button.form;
  let snapshot;
  let revision = 0;
  const invalidate = () => {
    revision++;
    snapshot = undefined;
    target.hidden = true;
    target.textContent = "";
    setAvailability(button, saveButton, form);
  };
  async function show(direct = false) {
    if (!readyToReview(form, target)) return;
    const attempt = ++revision;
    const quote = await preview(readForm(form));
    if (attempt !== revision || !form.isConnected) return;
    snapshot = quote.snapshot;
    target.hidden = !quote.error;
    target.textContent = quote.error ? translate(quote.error) : "";
    if (snapshot) form.dispatchEvent(new CustomEvent("invoicesReview", { detail: { direct } }));
  }
  form.addEventListener("input", invalidate);
  form.addEventListener("change", invalidate);
  saveButton?.addEventListener("click", () => observe(show(true)));
  button.addEventListener("click", () => observe(show()));
  invalidate();
  return () => snapshot;
}
