import { restoreRollPlan } from "./copy-rolls-core.js";
import { adjustedLines } from "./adjustment-core.js";
import { amountInput, resolveQuoteSelections } from "../../catalog/catalog-terms-core.js";
import { validRewardReference } from "../../catalog/services/reward-terms-core.js";
import { calculateTerms } from "../../catalog/expression-terms-core.js";

export function prepareRollTerms(terms, parameters, inputs, tenders, settings = {}) {
  const count = settings.priceCount ?? 1;

  if (!Number.isSafeInteger(count) || count < 1) return { error: "CatalogInvalidQuantity" };

  const eligible = new Set(parameters.filter(amountInput).map((input) => input.name));

  if (
    terms.price?.some((line) => Object.hasOwn(line, "parameter") && !eligible.has(line.parameter))
  )
    return { error: "CatalogInvalidQuantity" };
  if (terms.rewards?.some((line) => !validRewardReference(line, parameters)))
    return { error: "InvalidRewardInput" };
  terms = calculateTerms(terms, parameters, inputs, tenders);
  if (terms.error) return terms;

  const formulas = parameters.filter((input) => input.type === "inlineRoll");
  const context = {
    ...settings,
    inputs,
    tenders,
    rolls: new Set(formulas.map((input) => input.name)),
  };

  for (const side of ["price", "rewards"]) {
    terms[side] = adjustedLines(terms[side], context, side);
    if (!terms[side]) return { error: "CatalogInvalidQuantity" };
  }

  const quote = resolveRolls(terms, inputs, tenders, formulas);

  if (quote.rollPlan && settings.copiedRolls) restoreRollPlan(quote.rollPlan, settings.copiedRolls);

  return quote;
}

function resolveRolls(terms, inputs, tenders, formulas) {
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
    if (!line.expression && !names.has(line.parameter)) {
      fixed.push(line);
      continue;
    }

    const reference = line.expression ? { expression: line.expression } : { name: line.parameter };

    if (key === "tenderId" && line.secret === true) reference.secret = true;
    if (line.steps) reference.steps = line.steps;
    if (key === "tender" && line.item) {
      rolled.push({ ...reference, item: line.item });
      continue;
    }
    if (key === "tenderId" && line.uuid) {
      rolled.push({ ...reference, uuid: line.uuid });
      continue;
    }

    const tender = tenders.get(line[key]);

    if (!tender) return null;
    rolled.push({ ...reference, tenderId: tender.id ?? tender });
  }

  return { fixed, rolled };
}
