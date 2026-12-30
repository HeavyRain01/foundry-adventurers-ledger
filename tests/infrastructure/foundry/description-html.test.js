import assert from "node:assert/strict";
import test from "node:test";
import { ESLint } from "eslint";

test("the description sanitizer can construct safe fragments but cannot assign HTML", async () => {
  const eslint = new ESLint();
  const folder = "scripts/infrastructure/foundry/";
  const filePath = folder + "description-html.js";
  const source =
    'const safe = document.createElement("div");\n\nexport const html = safe.innerHTML;';
  const [allowed] = await eslint.lintText(source, { filePath });
  const [other] = await eslint.lintText(source, { filePath: folder + "other.js" });
  const [write] = await eslint.lintText('export function set(safe) { safe.innerHTML = ""; }', {
    filePath,
  });

  assert.deepEqual(allowed.messages, []);
  assert.deepEqual(
    other.messages.map((message) => message.messageId),
    ["element", "sink"],
  );
  assert.deepEqual(
    write.messages.map((message) => message.messageId),
    ["sink"],
  );
});
