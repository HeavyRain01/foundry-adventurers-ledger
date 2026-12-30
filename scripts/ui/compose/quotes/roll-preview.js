import { rollAverage, rollAverages, estimatedAmount } from "../../../core/roll-estimate.js";
import { originalRollSteps } from "../../../domains/transactions/quotes/copy-rolls-core.js";
import { catalogCurrencyChoices } from "../../../infrastructure/foundry/currency-setting.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

export function averageLabel(formula) {
  const average = rollAverage(formula);

  if (average === null) return "";

  const formatted = new Intl.NumberFormat(game.i18n.lang, { maximumFractionDigits: 4 }).format(
    average,
  );

  return translate("Adjust.Average", { value: formatted });
}

export function previewRolls(parameters, copied) {
  const formulas = parameters
    .filter((input) => input.type === "inlineRoll")
    .map((input) => copied?.formulas.find(({ name }) => name === input.name) ?? input);

  return rollAverages(formulas);
}

export function copiedSteps(line, side, copied) {
  if (!copied || !(line.parameter || line.expression)) return [];

  const { item, uuid, expression, parameter: name } = line;
  const tenderId = catalogCurrencyChoices().get(line.tender ?? line.tenderId)?.id;

  if (!item && !uuid && !tenderId) return [];

  const entry = { item, uuid, tenderId, expression, name };
  const price = side === "price";
  const saved = price ? copied.charges : (copied.rewards ?? []);

  return originalRollSteps(entry, saved, price ? "tender" : "reward") ?? [];
}

export function estimateLabel(entry, precision, context) {
  const estimate = estimatedAmount(entry, precision, context);

  return estimate === null ? "" : translate("Adjust.Estimate", { value: estimate });
}

function reviewFormula({ expression, name }, formulas, hidden) {
  const tokens = expression?.match(/@[a-zA-Z][a-zA-Z0-9_]*/g) ?? [];

  if (tokens.some((token) => hidden.includes(token.slice(1)))) return translate("Adjust.Delivery");

  return (
    expression ??
    formulas.find((input) => input.name === name)?.formula ??
    translate("Adjust.Delivery")
  );
}

export function reviewRolls({ inputs = {}, rollPlan, secretInputs = [] }) {
  const context = { inputs, rolls: rollAverages(rollPlan.formulas) };
  const formulas = rollPlan.formulas.map((input) => ({
    ...input,
    average: averageLabel(input.formula),
  }));

  function display(entry) {
    const target = entry.tender ?? entry.reward;

    if (target.secret) return entry;

    return {
      ...entry,
      formula: reviewFormula(entry, formulas, secretInputs),
      estimate: estimateLabel(entry, target.precision, context),
    };
  }

  return {
    formulas,
    charges: rollPlan.charges.map(display),
    rewards: (rollPlan.rewards ?? []).map(display),
  };
}
