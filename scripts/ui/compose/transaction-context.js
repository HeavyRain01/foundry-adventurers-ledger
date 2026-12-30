import { currencyAmountFields } from "../currencies/currency-amount.js";
import { editorCurrencies } from "../currencies/editor-currencies.js";
import { recipientOptions } from "./recipients/recipient-picker.js";

export function modeContext(services, selection, serviceMode) {
  const options = serviceMode
    ? services.options(selection)
    : {
        ...recipientOptions(),
        customQuote: true,
        quoteCategories: services.oneOff.categories(),
      };
  const copying = services.initial && !services.record;
  const error = options.error || (!options.recipients?.length && !copying && "NoEligibleActors");
  const saved = services.initial ?? selection?.edits;
  const context = {
    ...options,
    tenders: editorCurrencies(true),
    categoryOverflow: options.quoteCategories?.length > 4,
    unified: true,
    directDelivery: !services.record,
  };

  context.priceCurrencies = currencyAmountFields(context.tenders, saved?.selections);
  context.rewardCurrencies = currencyAmountFields(context.tenders, saved?.rewardSelections);

  return { context, error };
}
