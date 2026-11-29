import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { LOCALE_PREFIX, MODULE_ID } from "../../scripts/core/identity.js";

test("the manifest entry registers the module API under the shared identity", async (testContext) => {
  const manifestUrl = new URL("../../module.json", import.meta.url);
  const manifest = JSON.parse(await readFile(manifestUrl, "utf8"));
  assert.equal(manifest.id, MODULE_ID);
  const englishPath = manifest.languages.find((language) => language.lang === "en").path;
  const dictionary = JSON.parse(await readFile(new URL(englishPath, manifestUrl), "utf8"));
  assert.ok(Object.hasOwn(dictionary, LOCALE_PREFIX));

  const hooks = new Map();
  const module = {};
  testContext.mock.method(hooks, "set");
  globalThis.Hooks = { once: hooks.set.bind(hooks), on: hooks.set.bind(hooks) };
  globalThis.game = { modules: new Map([[manifest.id, module]]), settings: { register() {} } };
  testContext.after(() => {
    delete globalThis.Hooks;
    delete globalThis.game;
  });
  await import(new URL(manifest.esmodules[0], manifestUrl));

  assert.equal(hooks.set.mock.callCount(), 1);
  assert.equal(typeof hooks.get("init"), "function");
  hooks.get("init")();
  assert.deepEqual(module.api.resolveServiceTerms({ name: "Dinner" }), { name: "Dinner" });
});
