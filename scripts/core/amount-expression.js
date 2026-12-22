import { amountScale } from "./denominations.js";
import { amountUnits } from "./amount.js";

const TOKEN = /@[a-zA-Z][a-zA-Z0-9_]{0,39}|\d+(?:\.\d+)?|\.\d+|\S/g;
export const MAX_AMOUNT_EXPRESSION = 200;
const PRECEDENCE = new Map([
  ["+", 1],
  ["-", 1],
  ["*", 2],
  ["/", 2],
]);

class ExpressionError extends Error {}

// Keep exact fractions through the entire calculation, including chained divisions.
function decimal(text) {
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) throw new ExpressionError("invalidNumber");
  const places = text.split(".")[1]?.length ?? 0;
  return { numerator: BigInt(text.replace(".", "")), denominator: 10n ** BigInt(places) };
}

function calculate(left, operator, right) {
  if (operator === "/" && right?.numerator === 0n) throw new ExpressionError("divisionByZero");
  if (!left || !right) return null;
  const denominator = left.denominator * right.denominator;
  if (operator === "*") return { numerator: left.numerator * right.numerator, denominator };
  if (operator === "/") {
    const sign = right.numerator < 0n ? -1n : 1n;
    return {
      numerator: left.numerator * right.denominator * sign,
      denominator: left.denominator * right.numerator * sign,
    };
  }
  const first = left.numerator * right.denominator;
  const second = right.numerator * left.denominator;
  return { numerator: operator === "+" ? first + second : first - second, denominator };
}

function operand(state) {
  const token = state.tokens[state.index++];
  if (token === "(") {
    const group = evaluate(state);
    if (state.tokens[state.index++] !== ")") throw new ExpressionError("syntax");
    return group;
  }
  if (token?.startsWith("@")) return state.reference(token.slice(1));
  if (!token || !/^[.\d]/.test(token)) throw new ExpressionError("syntax");
  return decimal(token);
}

function evaluate(state, minimum = 1) {
  let left = operand(state);
  while (PRECEDENCE.get(state.tokens[state.index]) >= minimum) {
    const position = state.index;
    const operator = state.tokens[state.index++];
    const right = evaluate(state, PRECEDENCE.get(operator) + 1);
    state.highlight = position;
    left = calculate(left, operator, right);
    state.highlight = null;
  }
  return left;
}

function lookup({ parameters, inputs, rolls, draft }, pending, name) {
  const type = parameters.find((input) => input.name === name)?.type;
  if (type !== "number" && type !== "inlineRoll") throw new ExpressionError("invalidReference");
  const source = type === "number" ? inputs : rolls;
  if ((draft || type === "inlineRoll") && !Object.hasOwn(source, name)) {
    pending.add(name);
    return null;
  }
  if (!Object.hasOwn(source, name) || !Number.isFinite(source[name]))
    throw new ExpressionError("invalidNumber");
  return decimal(String(source[name]));
}

function settle({ numerator, denominator }, { item, precision = 0, draft }) {
  if (numerator <= 0n) return { error: "nonpositive" };
  // Half up, once, in the smallest unit supported by the destination.
  const digits = item ? 0 : precision;
  const scale = BigInt(amountScale(digits));
  const units = (numerator * scale * 2n + denominator) / (2n * denominator);
  if (!units) return { error: "nonpositive" };
  const amount = Number(units) / Number(scale);
  if (amountUnits(amount, digits) !== Number(units)) return { error: "overflow" };
  if (draft && (numerator * scale) % denominator && (numerator * 100n) % denominator === 0n)
    return { amount, beforeRounding: Number((numerator * 100n) / denominator) / 100 };
  return { amount };
}

// Drafts may reference declared inputs before a GM supplies sample values.
export function inspectAmountExpression(expression, options = {}) {
  return inspect(expression, { ...options, draft: true });
}

// Call with resolved numeric inputs at preview and the same recipient's rolls at issue.
export function evaluateAmountExpression(expression, options = {}) {
  const { range, ...outcome } = inspect(expression, { ...options, draft: false });
  return outcome;
}

function inspect(expression, options) {
  if (typeof expression !== "string") return { error: "syntax" };
  if (expression.length > MAX_AMOUNT_EXPRESSION)
    return { error: "tooLong", range: [MAX_AMOUNT_EXPRESSION, expression.length] };
  const pending = new Set();
  const context = { parameters: [], inputs: {}, rolls: {}, ...options };
  const matches = [...expression.matchAll(TOKEN)];
  const state = {
    tokens: matches.map(([token]) => token),
    index: 0,
    reference: (name) => lookup(context, pending, name),
  };
  try {
    const total = evaluate(state);
    if (state.index !== state.tokens.length) {
      state.highlight = state.index;
      throw new ExpressionError("syntax");
    }
    if (pending.size) return { pending: [...pending] };
    const settled = settle(total, context);
    return settled.error ? { ...settled, range: [0, expression.length] } : settled;
  } catch (error) {
    if (!(error instanceof ExpressionError)) throw error;
    const match = matches[state.highlight ?? state.index - 1];
    const start = match?.index ?? expression.length;
    return { error: error.message, range: [start, start + (match?.[0].length ?? 0)] };
  }
}
