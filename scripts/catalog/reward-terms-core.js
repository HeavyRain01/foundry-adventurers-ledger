import { amountInput } from "./catalog-terms-core.js";
import { validAmount } from "../core/amount.js";

export function rewardTerm(line) {
  const { amount, ...source } = line;
  return String(amount).startsWith("@") ? { ...source, parameter: amount.slice(1) } : line;
}

export function isRewardItem(uuid) {
  return /(?:^|\.)Item\.[\w-]+$/.test(uuid);
}

export function validRewardReference(line, parameters) {
  return (
    !Object.hasOwn(line, "parameter") ||
    Boolean(
      (line.tenderId || isRewardItem(line.uuid)) &&
        parameters.some((input) => amountInput(input) && input.name === line.parameter),
    )
  );
}

export function validRewardTerm(line, parameters, tenders) {
  if (Object.hasOwn(line, "parameter")) return validRewardReference(line, parameters);
  return (
    Boolean(line.uuid || line.tenderId) &&
    validAmount(line.amount, tenders.get(line.tenderId)?.precision)
  );
}
