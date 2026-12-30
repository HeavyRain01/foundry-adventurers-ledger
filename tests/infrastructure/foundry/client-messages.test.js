import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { observe, translate } from "../../../scripts/infrastructure/foundry/client-messages.js";
import { readImports } from "../../../tools/lint/import-sources.mjs";

test("client messages need only module identity and report the original rejection", async (context) => {
  const file = new URL(
    "../../../scripts/infrastructure/foundry/client-messages.js",
    import.meta.url,
  );
  const dependencies = readImports(readFileSync(file, "utf8"), file.pathname);
  const failure = Error("interrupted");
  const notifications = [];
  const log = context.mock.method(console, "error", () => {});

  assert.deepEqual(
    dependencies.map((dependency) => dependency.path),
    ["../../core/identity.js"],
  );
  globalThis.game = { i18n: { localize: (key) => key } };
  globalThis.ui = { notifications: { error: (message) => notifications.push(message) } };
  context.after(() => {
    delete globalThis.game;
    delete globalThis.ui;
  });
  assert.equal(translate("Starter.Title"), "INVOICES.Starter.Title");
  observe(Promise.reject(failure));
  await Promise.resolve();
  assert.equal(log.mock.calls[0].arguments[1], failure);
  assert.deepEqual(notifications, ["INVOICES.UnexpectedError"]);
});
