import assert from "node:assert/strict";
import test from "node:test";
import { ESLint } from "eslint";

const eslint = new ESLint({ fix: true });

test("spacing separates declaration groups, logic, returns and functions", async () => {
  const filePath = "scripts/domains/reporting/statistics/statistics-core.js";
  const spaced = `export function total(amount) {
  const scale = 2;
  let adjusted = amount * scale;

  if (!amount) return 0;
  adjusted += 1;

  const rounded = Math.round(adjusted);

  return rounded;
}

export function zero() { return 0; }
`;
  const [fixed] = await eslint.lintText(spaced.replaceAll("\n\n", "\n"), { filePath });

  assert.deepEqual(fixed.messages, []);
  assert.equal(fixed.output, spaced);
});

test("a lone return and consecutive guards need no extra padding", async () => {
  const source = `function amount(input) {
  return Number(input);
}

export function allowed(input) {
  if (!input) return false;
  if (input.disabled) return false;

  return amount(input.quantity) > 0;
}
`;
  const [checked] = await eslint.lintText(source, {
    filePath: "scripts/controllers/statistics-controller.js",
  });

  assert.deepEqual(checked.messages, []);
  assert.equal(checked.output, undefined);
});
