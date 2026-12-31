import assert from "node:assert/strict";
import test from "node:test";
import { meetsMinimum } from "../../../scripts/infrastructure/systems/compatibility.js";
import { currencyProvider } from "../../../scripts/infrastructure/systems/currencies/currency-system.js";
import { calendariaAPI } from "../../../scripts/infrastructure/foundry/calendar/calendaria-provider.js";

for (const [id, older, baseline, later] of [
  ["dnd5e", "6.1.1", "6.1.2", "6.10.0"],
  ["pf2e", "8.6.0", "8.6.1", "8.7.2"],
  ["sf2e", "1.7.1", "1.7.2", "2.0.0"],
  ["TheWitcherTRPG", "v14.2.0", "v14.2.1", "v14.3.2"],
]) {
  test(id + " accepts its tested currency baseline and newer releases", (t) => {
    const system = { id, version: older };

    globalThis.game = { system };
    t.after(() => delete globalThis.game);
    assert.deepEqual(currencyProvider().currencies(), []);
    assert.deepEqual(currencyProvider(id).currencies(), []);
    for (const version of [baseline, later]) {
      system.version = version;
      assert.ok(currencyProvider().starterLabel);
    }
  });
}

test("minimums distinguish prereleases, build metadata and missing versions", () => {
  for (const version of [undefined, "", "invalid", "8.6.1-beta.1", "8.6"])
    assert.equal(meetsMinimum(version, "8.6.1"), false);
  for (const version of ["8.6.1+build", "8.6.1.0", "8.10", "9"])
    assert.equal(meetsMinimum(version, "8.6.1"), true);
});

test("Calendaria still requires an active module and an exposed API", (t) => {
  const module = { version: "1.4.10", active: true };
  const api = {};

  globalThis.game = { modules: new Map([["calendaria", module]]) };
  globalThis.CALENDARIA = { api };
  t.after(() => {
    delete globalThis.game;
    delete globalThis.CALENDARIA;
  });
  assert.equal(calendariaAPI(), undefined);
  for (const version of ["1.4.11", "1.5.0"]) {
    module.version = version;
    assert.equal(calendariaAPI(), api);
  }
  module.active = false;
  assert.equal(calendariaAPI(), undefined);
  module.active = true;
  delete globalThis.CALENDARIA;
  assert.equal(calendariaAPI(), undefined);
});
