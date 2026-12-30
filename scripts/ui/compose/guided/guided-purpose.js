import { closeDialogOnEscape } from "../../../input/native-controls.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";
import { removalFor, termStep } from "./guided-core.js";
import { termsIn } from "./guided-sections.js";

function clearTerms(form, side) {
  const section = form.querySelector(side === "price" ? "[data-catalog-prices]" : "[data-rewards]");

  for (const input of section.querySelectorAll("[data-currency-amount]")) {
    if (!input.value && !input.dataset.quoteParameter && !input.validity.badInput) continue;
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  for (const flag of section.querySelectorAll("[data-secret-reward]:checked")) flag.checked = false;

  const rows = section.querySelector("[data-catalog-price-lines], [data-reward-lines]");

  rows.replaceChildren();
  form.querySelector('[data-adjustment="' + side + '"] [data-reset-percent]')?.click();
  rows.dispatchEvent(new Event("change", { bubbles: true }));
}

function change(state, purpose, remove) {
  const { form, draft } = state;

  if (remove) clearTerms(form, remove);
  draft.purpose = purpose;
  state.refresh();
  if (draft.step === "quote") return;

  const next = termStep(purpose, termsIn(form));
  const section = next === "price" ? "[data-catalog-prices]" : "[data-rewards]";

  state.go(next, form.querySelector(section));
}

function confirmRemoval(state, purpose, side) {
  const { host, form } = state;
  const dialog = host.querySelector("[data-remove-terms]");
  const price = side === "price";
  const label = translate(price ? "Guided.RemovePrice" : "Guided.RemoveRewards");

  dialog.querySelector("h3").textContent = label;
  dialog.querySelector("p").textContent = translate(
    price ? "Guided.LosePrice" : "Guided.LoseRewards",
  );

  const remove = dialog.querySelector("[data-remove-side]");

  remove.textContent = label;
  remove.onclick = () => dialog.close("remove");
  dialog.querySelector("[data-keep-both]").onclick = () => dialog.close("keep");
  dialog.querySelector("[data-cancel-purpose]").onclick = () => dialog.close("cancel");
  dialog.returnValue = "cancel";
  dialog.onclose = () => {
    if (!form.isConnected || state.form !== form) return;
    if (dialog.returnValue === "remove") change(state, purpose, side);
    else if (dialog.returnValue === "keep") change(state, "exchange");
    else host.querySelector("[data-purpose] :checked")?.focus();
  };
  dialog.showModal();
}

export function bindPurpose(state) {
  closeDialogOnEscape(state.host.querySelector("[data-remove-terms]"));
  state.host.querySelector("[data-purpose]").addEventListener("change", ({ target }) => {
    const purpose = target.value;
    const side = removalFor(purpose, termsIn(state.form));

    if (!side) return change(state, purpose);
    state.refresh();
    confirmRemoval(state, purpose, side);
  });
}
