import assert from "node:assert/strict";
import test from "node:test";
import { inspectImports } from "../../tools/lint/import-graph.mjs";

test("shared controls can use other blocks without importing their hosts", () => {
  const graph = new Map([
    ["ui/catalog/editor.js", ""],
    ["ui/compose/editor.js", ""],
    ["ui/blocks/source/drop.js", ""],
    ["ui/blocks/terms/editor.js", 'import "../source/drop.js";'],
  ]);

  assert.deepEqual(inspectImports(graph), []);
  for (const host of ["catalog", "compose"]) {
    graph.set("ui/blocks/terms/editor.js", `import("../../${host}/editor.js");`);
    assert.match(inspectImports(graph)[0], /Shared controls cannot import/);
  }
});
