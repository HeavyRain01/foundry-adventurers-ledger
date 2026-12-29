import { evaluateAmountExpression, inspectAmountExpression } from "../../core/amount-expression.js";

export function expressionText(quantity) {
  return typeof quantity === "string" && /[+*/()-]/.test(quantity) && !/^-\d/.test(quantity);
}

export function quantityTerm(quantity) {
  if (expressionText(quantity)) return { expression: quantity.trim() };
  if (String(quantity).startsWith("@")) return { parameter: quantity.slice(1) };

  return { amount: Number(quantity) };
}

export function validExpression(expression, parameters, precision, item) {
  return (
    expressionText(expression) &&
    !inspectAmountExpression(expression, { parameters, precision, item }).error
  );
}

function calculateLines(lines = [], context, key) {
  const resolved = [];

  for (const line of lines) {
    if (!Object.hasOwn(line, "expression")) {
      resolved.push(line);
      continue;
    }

    const { expression, ...source } = line;
    const item = Boolean(line.item || line.uuid);
    const precision = context.tenders.get(line[key])?.precision;
    const calculation = evaluateAmountExpression(expression, { ...context, precision, item });

    if (calculation.error === "invalidReference") return { error: "InvalidRewardInput" };
    if (calculation.error) return { error: "ExpressionErrors." + calculation.error };
    resolved.push(calculation.pending ? line : { ...source, amount: calculation.amount });
  }

  return resolved;
}

export function calculateTerms(terms, parameters, inputs, tenders) {
  const context = { parameters, inputs, tenders };
  const price = calculateLines(terms.price, context, "tender");

  if (price.error) return price;

  const rewards = calculateLines(terms.rewards, context, "tenderId");

  if (rewards.error) return rewards;

  return { price, rewards };
}
