import assert from "node:assert/strict";
import test from "node:test";
import { createCurrenciesController } from "../../scripts/controllers/currencies-controller.js";

function pending() {
  const request = Promise.withResolvers();
  let active = true;
  let calls = 0;
  const command = () => {
    calls++;

    return request.promise;
  };
  const controller = createCurrenciesController({
    current: () => active,
    saveCurrencies: command,
    resetCurrencies: command,
    saveReportingSettings: command,
  });

  return {
    ...request,
    controller,
    calls: () => calls,
    revoke: () => {
      active = false;
    },
  };
}

test("Renders and saves are scoped to one currency pane and reject older work", async () => {
  const first = pending();
  const second = pending();
  const oldRender = first.controller.begin();
  const otherRender = second.controller.begin();
  const save = first.controller.save([], [], "[]");

  assert.equal(oldRender(), false);
  assert.equal(otherRender(), true);
  assert.equal(await first.controller.restore(), undefined);
  assert.equal(first.calls(), 1);
  first.controller.begin();
  first.resolve(null);
  assert.equal(await save, undefined);
  assert.equal(otherRender(), true);
});

test("Closing or losing the GM ignores late success, failure and subsequent commands", async () => {
  for (const finish of ["close", "revoke"]) {
    for (const succeed of [true, false]) {
      const session = pending();
      const save = session.controller.saveRates({}, "{}");

      if (finish === "close") session.controller.close();
      else session.revoke();
      if (succeed) session.resolve(null);
      else session.reject(new Error("late"));
      assert.equal(await save, undefined);
      assert.equal(await session.controller.restore(), undefined);
      assert.equal(session.calls(), 1);
    }
  }
});

test("Current save failures reach the editor and allow a fresh attempt", async () => {
  const failure = new Error("retry");
  let attempts = 0;
  const pane = createCurrenciesController({
    current: () => true,
    resetCurrencies: async () => {
      if (++attempts === 1) throw failure;

      return null;
    },
    saveCurrencies: () => "InvalidDefinition",
  });

  await assert.rejects(pane.restore(), failure);
  assert.deepEqual(await pane.restore(), { error: null });
  assert.deepEqual(await pane.save(), { error: "InvalidDefinition" });
});
