import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateAmountExpression as evaluate,
  inspectAmountExpression as inspect,
} from "../../scripts/core/amount-expression.js";

const parameters = [
  { type: "number", name: "nights" },
  { type: "number", name: "rate" },
  { type: "inlineRoll", name: "bonus" },
  { type: "inlineRoll", name: "tip" },
  { type: "text", name: "guest" },
];
const quote = { parameters, inputs: { nights: 3, rate: 5, guest: "3" } };
const fractional = { precision: 2 };

test("service inputs use ordinary operator precedence and left associativity", () => {
  assert.deepEqual(evaluate("5 * @nights", quote), { amount: 15 });
  assert.deepEqual(evaluate("@rate * (@nights + 1) - 2", quote), { amount: 18 });
  assert.deepEqual(evaluate("20 / 2 / 5"), { amount: 2 });
  assert.deepEqual(evaluate("8 - 3 - 1"), { amount: 4 });
  assert.deepEqual(evaluate("(1 - 4) / (1 - 2)"), { amount: 3 });
});

test("only the final amount rounds half up at the target precision", () => {
  assert.deepEqual(evaluate("10 / 3 * 3", fractional), { amount: 10 });
  assert.deepEqual(evaluate("10 / 3", fractional), { amount: 3.33 });
  assert.deepEqual(evaluate("1 / 8", fractional), { amount: 0.13 });
  assert.deepEqual(evaluate("1.005 * 1", fractional), { amount: 1.01 });
  assert.deepEqual(evaluate("0.1 + .2", fractional), { amount: 0.3 });
  assert.deepEqual(evaluate("5 / 2", { precision: 0 }), { amount: 3 });
  assert.deepEqual(evaluate("5 / 2", { item: true, precision: 2 }), { amount: 3 });
  assert.deepEqual(evaluate("7 / 3", { item: true }), { amount: 2 });
});

test("pending rolls resolve once per named input using the supplied recipient totals", () => {
  const expression = "@nights * @bonus + @bonus + @tip";
  assert.deepEqual(evaluate(expression, quote), { pending: ["bonus", "tip"] });
  const partial = { ...quote, rolls: { bonus: 2 } };
  assert.deepEqual(evaluate(expression, partial), { pending: ["tip"] });
  const issued = { ...quote, rolls: { bonus: 2, tip: 1 } };
  assert.deepEqual(evaluate(expression, issued), { amount: 9 });
  assert.deepEqual(evaluate("@bonus / 0", quote), { error: "divisionByZero" });
  assert.deepEqual(evaluate("3 / @bonus", { ...quote, rolls: { bonus: 0 } }), {
    error: "divisionByZero",
  });
});

test("expressions reject invalid inputs and unsafe, negative or rounded-away totals", () => {
  for (const expression of ["@unknown", "@guest", "@constructor"])
    assert.deepEqual(evaluate(expression, quote), { error: "invalidReference" });
  for (const nights of [undefined, Infinity, NaN, "2", null])
    assert.deepEqual(evaluate("@nights", { parameters, inputs: { nights } }), {
      error: "invalidNumber",
    });
  for (const expression of ["1 - 2", "1 - 1", "1 / 3"])
    assert.deepEqual(evaluate(expression), { error: "nonpositive" });
  assert.deepEqual(evaluate("1 / 201", fractional), { error: "nonpositive" });
  assert.deepEqual(evaluate("9007199254740991 + 1"), { error: "overflow" });
});

test("only bounded arithmetic is accepted", () => {
  for (const text of ["", "()", "1 +", "(2", "3)", "1 2", "2**3", "2d6", "2(3)", "alert(1)"])
    assert.deepEqual(evaluate(text), { error: "syntax" }, text);
  assert.deepEqual(evaluate("1".repeat(201)), { error: "tooLong" });
});

test("drafts accept declared inputs without samples and locate invalid text", () => {
  assert.deepEqual(inspect("@nights * @rate", { parameters }), { pending: ["nights", "rate"] });
  assert.deepEqual(inspect("@nights * @rate", quote), { amount: 15 });
  assert.deepEqual(inspect("5 * @guest", quote), { error: "invalidReference", range: [4, 10] });
  assert.deepEqual(inspect("5 * ", quote), { error: "syntax", range: [4, 4] });
  assert.deepEqual(inspect("5   3"), { error: "syntax", range: [4, 5] });
  assert.deepEqual(inspect("12 / (3 - 3)"), { error: "divisionByZero", range: [3, 4] });
  assert.deepEqual(inspect("1 / 3"), { error: "nonpositive", range: [0, 5] });
});
