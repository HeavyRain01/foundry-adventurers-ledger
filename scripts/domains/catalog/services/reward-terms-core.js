import { amountInput } from "../catalog-terms-core.js";
import { validAmount } from "../../../core/amount.js";
import { lootSelection } from "../../../core/loot.js";
import { expressionText, validExpression } from "../expression-terms-core.js";

export function rewardTerm(line) {
  const { amount, ...source } = line;

  if (expressionText(amount)) return { ...source, expression: amount.trim() };

  return String(amount).startsWith("@") ? { ...source, parameter: amount.slice(1) } : line;
}

export function isRewardItem(uuid) {
  return /(?:^|\.)Item\.[\w-]+$/.test(uuid);
}

export function validRewardReference(line, parameters) {
  if (
    line.itemInput &&
    !parameters.some((input) => input.name === line.itemInput && input.type === "item")
  )
    return false;
  if (Object.hasOwn(line, "expression"))
    return Boolean(line.itemInput || line.tenderId || isRewardItem(line.uuid));

  return (
    !Object.hasOwn(line, "parameter") ||
    Boolean(
      (line.itemInput || line.tenderId || isRewardItem(line.uuid)) &&
        parameters.some((input) => amountInput(input) && input.name === line.parameter),
    )
  );
}

export function validRewardTerm(line, parameters, tenders) {
  if (Object.hasOwn(line, "lootTableUuid")) return Boolean(lootSelection(line));
  if (Object.hasOwn(line, "expression"))
    return (
      validRewardReference(line, parameters) &&
      validExpression(
        line.expression,
        parameters,
        tenders.get(line.tenderId)?.precision,
        Boolean(line.uuid || line.itemInput),
      )
    );
  if (Object.hasOwn(line, "parameter")) return validRewardReference(line, parameters);

  return (
    validRewardReference(line, parameters) &&
    Boolean(line.itemInput || line.uuid || line.tenderId) &&
    validAmount(line.amount, tenders.get(line.tenderId)?.precision)
  );
}
