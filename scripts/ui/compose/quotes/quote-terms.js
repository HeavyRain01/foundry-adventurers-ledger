import { rememberQuote } from "./quote-refresh.js";
import { quoteAdjustments } from "./quote-adjustments.js";
import { bindQuoteParameters } from "../../blocks/suggestions/input-suggestion-options.js";
import { bindQuoteAmounts, initializeQuoteAmounts } from "./quote-amounts.js";
import {
  changedTerms,
  editedTerms,
  refreshedTerms,
} from "../../../domains/transactions/quotes/quote-edits-core.js";
import { tenderKey } from "../../../domains/currencies/tenders/tender-core.js";
import { bindServiceDetails } from "../../catalog/services/service-quote-details.js";
import { invoiceTerms } from "../composer.js";
import { editorCurrencies } from "../../currencies/editor-currencies.js";
import { currencyAmountFields } from "../../currencies/currency-amount.js";
import { bindCatalogPrices } from "../../blocks/term-editor/catalog-prices.js";
import { bindRewards, refreshRewardDrop } from "../../blocks/term-editor/reward-lines.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../../templates/dom.js";

function startingTerms(original, saved) {
  if (!saved) return original;
  if (saved.refresh) return refreshedTerms(saved.previous, saved, original);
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

export function updateTermHeading(label) {
  const reward = !!label.closest("[data-rewards]");
  let key = reward ? "Rewards" : "CatalogPrice";
  const service =
    label.closest(".invoices-guided-body") && label.closest("form")?.elements.serviceId;

  if (service || label.closest("[data-guided-step]"))
    key = reward ? "Guided.BaseRewards" : "Guided.BasePrice";
  else if (label.hasAttribute("data-adjusted"))
    key = reward ? "Adjust.BeforeRewards" : "Adjust.BeforePrice";

  const text = translate(key);

  if (label.textContent !== text) label.textContent = text;
}

function update(form, original) {
  refreshRewardDrop(form);

  const fields = invoiceTerms(form);
  const changes = changedTerms(original, editedTerms(fields));
  const status = form.querySelector("[data-terms-status]");
  const messages = [];

  for (const button of form.querySelectorAll("[data-restore-terms]")) {
    const reward = !!button.closest("[data-rewards]");
    const side = reward ? "rewards" : "price";
    const adjusted = changes[side] && fields.adjustments?.[side]?.percent;

    button.hidden = !changes[side];

    const label = button.parentElement.querySelector("[data-term-heading]");

    label.toggleAttribute("data-adjusted", !!adjusted);
    updateTermHeading(label);
    if (adjusted) messages.push(translate(reward ? "Adjust.EditedRewards" : "Adjust.EditedPrice"));
    else if (reward && changes.rewards) messages.push(translate("ModifiedRewards"));
  }
  status.hidden = !messages.length;
  status.querySelector("strong").textContent = messages.join(" · ");
}

function termSections(terms) {
  return Promise.all([editor("price", terms.price), editor("rewards", terms.rewards)]);
}

export function bindQuoteTerms(form, service, saved) {
  bindServiceDetails(form, service);

  const root = form.querySelector(".invoices-transaction-terms");

  bindQuoteAmounts(form, root);

  const adjustments = quoteAdjustments(form);
  let original;
  let revision = 0;

  async function refresh(initial) {
    const current = ++revision;

    adjustments.clear(initial);

    const selection = Object.fromEntries(new FormData(form));

    root.inert = true;
    form.querySelector("[data-terms-status]").hidden = true;
    original = service.termsFor(selection);
    if (!original) return;

    const terms = startingTerms(original, initial);
    const sections = await termSections(terms);

    if (current !== revision) return;
    root.replaceChildren(...sections);
    form.dataset.inheritedCoins = JSON.stringify(original.extraCurrencies ?? []);
    form.refreshCoins?.();
    initializeSection(form, root, service, selection, adjustments, original, initial?.copiedRolls);
    update(form, original);
    form.dispatchEvent(
      new CustomEvent("invoicesTermsReady", { detail: { refresh: initial?.refresh } }),
    );
  }

  bindRefresh(form, root, refresh, () => original);
  observe(refresh(saved));
}

function initializeSection(form, root, service, selection, adjustments, original, copiedRolls) {
  const parameters = service.inputsFor(selection);

  bindQuoteParameters(root, parameters);
  initializeQuoteAmounts(form, root);
  root.inert = false;

  const presets = service.adjustmentsFor(selection);

  rememberQuote(form, original, presets, copiedRolls);
  adjustments.show(parameters, presets);
}

function bindRefresh(form, root, refresh, current) {
  for (const key of ["serviceId", "attachmentId", "variantId"])
    form.elements[key].addEventListener("change", () => observe(refresh()));
  for (const event of ["input", "change"])
    form.addEventListener(event, ({ target }) => {
      if (current() && (root.contains(target) || target.closest("[data-adjustments]")))
        update(form, current());
    });
  root.addEventListener("click", (event) => observe(restoreSection(event, current())));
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
  form.refreshCoins?.();
  initializeQuoteAmounts(form, next);
  next.dispatchEvent(new Event("change", { bubbles: true }));
  next.querySelector("input:not(:disabled)")?.focus();
}
