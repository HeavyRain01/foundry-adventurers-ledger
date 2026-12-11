import { bindQuoteParameters } from "./input-suggestion-options.js";
import { bindQuoteAmounts, initializeQuoteAmounts } from "./quote-amounts.js";
import { changedTerms, editedTerms } from "../catalog/quote-edits-core.js";
import { tenderKey } from "../invoices/tender-core.js";
import { bindServiceDetails } from "./service-quote-details.js";
import { invoiceTerms } from "./composer.js";
import { editorCurrencies } from "./catalog-editor-context.js";
import { currencyAmountFields } from "./currency-amount.js";
import { bindCatalogPrices } from "./catalog-prices.js";
import { bindRewards } from "./reward-lines.js";
import { observe, translate } from "./dialogs.js";
import { renderDialogContent } from "./templates/dom.js";

function startingTerms(original, saved) {
  if (!saved) return original;
  if (saved.completeTerms) return editedTerms(saved);
  const legacy = (rows = []) =>
    rows.map((row) =>
      row.tenderId ? { ...row, tenderId: tenderKey(JSON.parse(row.tenderId)) } : row,
    );
  const added = editedTerms({
    selections: legacy(saved.selections),
    rewardSelections: legacy(saved.rewardSelections),
  });
  return {
    price: [...(original.price ?? []), ...added.price],
    rewards: [...(original.rewards ?? []), ...added.rewards],
  };
}

async function editor(key, lines = []) {
  const rewardEditor = key === "rewards";
  const body = await renderDialogContent("term-editor", {
    catalogMode: true,
    unified: true,
    currencyColumns: true,
    rewardEditor,
    currencies: currencyAmountFields(editorCurrencies(), lines),
    restoreLabel: translate(rewardEditor ? "RestoreRewards" : "RestorePrice"),
  });
  if (rewardEditor) bindRewards(body, lines);
  else bindCatalogPrices(body, lines);
  return body.firstElementChild;
}

function update(form, original) {
  const changes = changedTerms(original, editedTerms(invoiceTerms(form)));
  form.querySelector("[data-terms-status]").hidden = !changes.rewards;
  for (const button of form.querySelectorAll("[data-restore-terms]"))
    button.hidden = !changes[button.closest("[data-rewards]") ? "rewards" : "price"];
}

function termSections(terms) {
  return Promise.all([editor("price", terms.price), editor("rewards", terms.rewards)]);
}

export function bindQuoteTerms(form, service, saved) {
  bindServiceDetails(form, service);
  const root = form.querySelector(".invoices-transaction-terms");
  bindQuoteAmounts(form, root);
  let original;
  let revision = 0;
  async function refresh(initial) {
    const current = ++revision;
    const selection = Object.fromEntries(new FormData(form));
    original = service.termsFor(selection);
    root.inert = true;
    form.querySelector("[data-terms-status]").hidden = true;
    if (!original) return;
    const terms = startingTerms(original, initial);
    const sections = await termSections(terms);
    if (current !== revision) return;
    root.replaceChildren(...sections);
    bindQuoteParameters(root, service.inputsFor(selection));
    initializeQuoteAmounts(form, root);
    root.inert = false;
    update(form, original);
  }
  for (const key of ["serviceId", "attachmentId", "variantId"])
    form.elements[key].addEventListener("change", () => observe(refresh()));
  for (const event of ["input", "change"])
    root.addEventListener(event, () => original && update(form, original));
  root.addEventListener("click", (event) => observe(restoreSection(event, original)));
  observe(refresh(saved));
}

async function restoreSection(event, original) {
  const button = event.target.closest("[data-restore-terms]");
  if (!button || !original) return;
  const section = button.closest(".invoices-term-editor");
  const key = section.matches("[data-rewards]") ? "rewards" : "price";
  const next = await editor(key, original[key]);
  if (!button.isConnected) return;
  const form = button.closest("form");
  section.replaceWith(next);
  initializeQuoteAmounts(form, next);
  next.dispatchEvent(new Event("change", { bubbles: true }));
  next.querySelector("input:not(:disabled)")?.focus();
}
