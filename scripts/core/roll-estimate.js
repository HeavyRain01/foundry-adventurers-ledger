import { evaluateAmountExpression } from "./amount-expression.js";
import { adjustedAmount } from "./adjustments.js";

// Each dice term is independent. A random divisor or a Foundry modifier needs
// its distribution, so leave those formulas pending rather than guessing.
function factor(tokens, allowDice) {
  const token = tokens.shift();
  if (token === "(") {
    const group = sum(tokens, allowDice);
    return tokens.shift() === ")" ? group : NaN;
  }
  if (token === "-") return -factor(tokens, allowDice);
  if (/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(token)) return Number(token);
  const dice = /^(\d*)d(\d+)$/i.exec(token);
  if (!allowDice || !dice) return NaN;
  const count = Number(dice[1] || 1);
  const faces = Number(dice[2]);
  if (!count || !faces || !Number.isSafeInteger(count * (faces + 1))) return NaN;
  return (count * (faces + 1)) / 2;
}

function product(tokens, allowDice) {
  let total = factor(tokens, allowDice);
  while (tokens[0] === "*" || tokens[0] === "/") {
    const operator = tokens.shift();
    const operand = factor(tokens, allowDice && operator !== "/");
    total = operator === "*" ? total * operand : total / operand;
  }
  return total;
}

function sum(tokens, allowDice) {
  let total = product(tokens, allowDice);
  while (tokens[0] === "+" || tokens[0] === "-") {
    const sign = tokens.shift() === "+" ? 1 : -1;
    total += sign * product(tokens, allowDice);
  }
  return total;
}

export function rollAverage(formula) {
  if (typeof formula !== "string" || formula.length > 100) return null;
  const tokens = formula.match(/\d*d\d+|\d+(?:\.\d+)?|\.\d+|\S/gi);
  if (!tokens) return null;
  const average = sum(tokens, true);
  return !tokens.length && Number.isFinite(average) && Math.abs(average) <= Number.MAX_SAFE_INTEGER
    ? average
    : null;
}

export function rollAverages(formulas) {
  const entries = formulas.map(({ name, formula }) => [name, rollAverage(formula)]);
  return Object.fromEntries(entries.filter(([, average]) => average !== null));
}

// This is the quote evaluated at the mean inputs, not an expected payout.
// It is display-only, never a resolved quantity or an availability check.
export function estimatedAmount({ expression, name, steps }, precision, { inputs, rolls }) {
  const parameters = [
    ...Object.keys(inputs)
      .filter((key) => Number.isFinite(inputs[key]))
      .map((key) => ({ name: key, type: "number" })),
    ...Object.keys(rolls).map((key) => ({ name: key, type: "inlineRoll" })),
  ];
  const { amount } = evaluateAmountExpression(expression ?? "@" + name, {
    parameters,
    inputs,
    rolls,
    precision,
  });
  return amount === undefined ? null : adjustedAmount(amount, precision, steps);
}
