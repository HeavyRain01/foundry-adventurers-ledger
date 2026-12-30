import { confirmQuoteChange } from "../draft-dialog.js";
import { eligibleQuote } from "./quote-folders.js";
import { hasQuoteEdits } from "./quote-refresh.js";

const replacements = new WeakMap();

export function registerQuoteReplacement(host, replace) {
  replacements.set(host.querySelector("[data-transaction]"), replace);
}

async function replaceQuote(form, key, recordId) {
  const { serviceId, attachmentId, variantId } = form.elements;
  const selection =
    key === "serviceId"
      ? { serviceId: recordId }
      : {
          serviceId: serviceId.value,
          attachmentId: attachmentId.value,
          variantId: variantId.value,
          [key]: recordId,
        };
  const host = form.closest("[data-transaction]");

  await replacements.get(host)(selection);
  host.querySelector('[data-quote-field="' + key + '"]')?.focus();
}

export async function chooseQuote(state, recordId) {
  const { form, active, dialog } = state;
  const select = form.elements[active];

  dialog.close();
  if (select.selectedIndex >= 0 && select.value === recordId) return;
  if (!eligibleQuote(state, recordId)) return;
  if (replacements.has(form.closest("[data-transaction]")) && hasQuoteEdits(form, active)) {
    if (!(await confirmQuoteChange(form))) return;
    if (state.active === active && eligibleQuote(state, recordId))
      await replaceQuote(form, active, recordId);

    return;
  }
  select.value = recordId;
  select.dispatchEvent(
    new CustomEvent("change", { bubbles: true, detail: { composerSync: true } }),
  );
}
