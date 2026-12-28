import assert from "node:assert/strict";
import test from "node:test";
import { currencyPropertyPaths } from "../../../scripts/infrastructure/foundry/foundry-currency-paths.js";

test("legacy templates supply numeric paths without a world document or system adapter", () => {
  const template = { wallet: { brass: 0 }, description: "", pockets: [{ amount: 1 }] };

  globalThis.CONFIG = { Actor: { dataModels: {} }, Item: { dataModels: {} } };
  globalThis.game = {
    model: {
      Actor: { hero: template, rival: template },
      Item: { token: { quantity: "1", worth: 12 }, parcel: { count: 3 } },
    },
  };
  try {
    assert.deepEqual(currencyPropertyPaths("Actor"), [{ path: "system.wallet.brass", label: "" }]);
    assert.deepEqual(
      currencyPropertyPaths("Item", "token").map(({ path }) => path),
      ["system.quantity", "system.worth"],
    );
    assert.deepEqual(currencyPropertyPaths("Item", "unknown"), []);
  } finally {
    delete globalThis.CONFIG;
    delete globalThis.game;
  }
});
