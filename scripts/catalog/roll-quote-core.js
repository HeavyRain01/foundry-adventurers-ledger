import { amountInput, resolveQuoteSelections } from "./catalog-terms-core.js";
import { validRewardReference } from "./reward-terms-core.js";

export function prepareRollTerms(terms, parameters, inputs, tenders) {
  const eligible = new Set(parameters.filter(amountInput).map((input) => input.name));
  if (
    terms.price?.some((line) => Object.hasOwn(line, "parameter") && !eligible.has(line.parameter))
  )
    return { error: "CatalogInvalidQuantity" };
  if (terms.rewards?.some((line) => !validRewardReference(line, parameters)))
    return { error: "InvalidRewardInput" };
  const formulas = parameters.filter((input) => input.type === "inlineRoll");
  if (!formulas.length) return resolveQuoteSelections(terms, inputs, tenders);
  const names = new Set(formulas.map((input) => input.name));
  const price = splitRolls(terms.price, names, tenders, "tender");
  const rewards = splitRolls(terms.rewards, names, tenders, "tenderId");
  if (!price) return { error: "CatalogTenderUnavailable" };
  if (!rewards) return { error: "CatalogRewardTenderUnavailable" };
  const resolved = resolveQuoteSelections(
    { price: price.fixed, rewards: rewards.fixed },
    inputs,
    tenders,
  );
  return { ...resolved, rollPlan: { formulas, charges: price.rolled, rewards: rewards.rolled } };
}

function splitRolls(lines = [], names, tenders, key) {
  const fixed = [];
  const rolled = [];
  for (const line of lines) {
    if (!names.has(line.parameter)) {
      fixed.push(line);
      continue;
    }
    if (key === "tender" && line.item) {
      rolled.push({ name: line.parameter, item: line.item });
      continue;
    }
    if (key === "tenderId" && line.uuid) {
      rolled.push({ name: line.parameter, uuid: line.uuid });
      continue;
    }
    const tender = tenders.get(line[key]);
    if (!tender) return null;
    rolled.push({ name: line.parameter, tenderId: tender.id ?? tender });
  }
  return { fixed, rolled };
}
