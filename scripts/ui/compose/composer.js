import { quoteOptions } from "../currencies/currency-picker.js";
import { servicePricing } from "../shared/shared-composer.js";
import { adjustmentFields } from "../blocks/term-editor/term-adjustment.js";
import { resolveDrawDescription } from "../../infrastructure/foundry/quotes/table-description.js";
import { quoteDraws } from "./quotes/quote-table-inputs.js";
import { bindImage } from "../catalog/services/service-media.js";
import { bindCatalogPrices, selectedCatalogPrices } from "../blocks/term-editor/catalog-prices.js";
import { bindDescriptions, readDescription } from "../blocks/rich-description/descriptions.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { bindRewards, selectedRewards } from "../blocks/term-editor/reward-lines.js";
import { renderDialogContent } from "../templates/dom.js";

export function invoiceForm(form) {
  const source = readDescription(form);
  const draws = quoteDraws(form);
  const rolledText = draws.rollTable?.value;
  const description = resolveDrawDescription(
    source.description,
    rolledText ? { rollTable: rolledText } : {},
    source.descriptionFormat,
    draws.rollTable ? { rollTable: draws.rollTable } : {},
    true,
  );

  return {
    ...Object.fromEntries(new FormData(form)),
    ...source,
    ...description,
    ...invoiceTerms(form),
  };
}

export function invoiceTerms(form) {
  const reference = form.querySelector("[data-recipient-picker]")?.dataset.listReference;

  return {
    ...quoteOptions(form),
    ...(reference && { listReference: JSON.parse(reference) }),
    ...(form.elements.namedItem("serviceId") && {
      completeTerms: true,
      ...adjustmentFields(form),
      ...servicePricing(form),
    }),
    selections: selectedCatalogPrices(form).map(({ tender, item, itemInput, quantity }) =>
      itemInput
        ? { itemInput, amount: quantity }
        : item
          ? { item, amount: quantity }
          : { tenderId: tender, amount: quantity },
    ),
    rewardSelections: selectedRewards(form),
    ...(form.dataset.descriptionEdited && { descriptionEdited: true }),
  };
}

export function bindComposer(element, initial) {
  const artwork = element.querySelector("[data-quote-artwork]");

  if (artwork) {
    artwork.querySelector('[name="image"]').value = initial?.image ?? "";
    bindImage(artwork);
  }
  bindDescriptions(element);
  bindCatalogPrices(element, initial?.selections);
  bindRewards(element, initial?.rewardSelections);
}

export async function composerPanel(options, error) {
  const body = await renderDialogContent("compose-panel", {
    eligible: !error,
    empty: error && translate(error),
  });
  const form = body.querySelector("form");

  if (form) {
    const fields = await renderDialogContent("composer", options);

    form.querySelector("[data-compose-fields]").replaceChildren(fields);
  }

  return { body, form };
}

export function trackDraft(form) {
  for (const event of ["input", "change"]) {
    form.addEventListener(event, (change) => {
      if (change.detail?.composerSync) return;
      if (change.target.matches("[data-quote-table]")) form.dataset.manualDraw = "true";
      form.dataset.draft = "true";
    });
  }
}
