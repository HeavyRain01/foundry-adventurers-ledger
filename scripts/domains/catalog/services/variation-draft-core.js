import { amountInput, validDescriptionInputs } from "../catalog-terms-core.js";
import { validRewardReference } from "./reward-terms-core.js";

export function variationDraftError(draft, parameters, saved = []) {
  if (draft?.error || !parameters) return draft?.error;

  const hasItem = (name) =>
    parameters.some((input) => input.type === "item" && input.name === name);
  const numbers = new Set(parameters.filter(amountInput).map(({ name }) => name));

  if (
    (draft?.next ?? saved).some(
      ({ terms }) =>
        !validDescriptionInputs(terms?.source?.text, parameters) ||
        terms?.price?.some(
          ({ parameter, itemInput }) =>
            (itemInput && !hasItem(itemInput)) || (parameter && !numbers.has(parameter)),
        ) ||
        terms?.rewards?.some((line) => !validRewardReference(line, parameters)),
    )
  )
    return "VariationInvalidTerms";
}
