import assert from "node:assert/strict";
import test from "node:test";
import {
  browserCheckpoint,
  receipts,
  saveReceipts,
} from "../../../scripts/infrastructure/persistence/notification-receipts.js";

function client(context) {
  const calls = [];
  const saved = new Map();
  const game = {
    world: { id: "world" },
    user: {
      id: "player",
      getFlag: (...args) => calls.push(args),
      setFlag: (...args) => calls.push(args),
    },
  };
  const localStorage = {
    getItem: (key) => saved.get(key),
    setItem: (key, entry) => saved.set(key, entry),
  };

  for (const [key, value] of Object.entries({ game, localStorage })) {
    const prior = Object.getOwnPropertyDescriptor(globalThis, key);

    Object.defineProperty(globalThis, key, { configurable: true, value });
    context.after(() =>
      prior ? Object.defineProperty(globalThis, key, prior) : delete globalThis[key],
    );
  }

  return { game, calls, saved };
}

test("the user flag and legacy browser key keep their saved names and separate worlds", (context) => {
  const { game, calls, saved } = client(context);

  receipts();
  saveReceipts(["opaque"]);
  assert.deepEqual(calls, [
    ["adventurers-ledger", "arrivalReceipts"],
    ["adventurers-ledger", "arrivalReceipts", ["opaque"]],
  ]);

  const checkpoint = browserCheckpoint("invoice");

  checkpoint.save("notice");
  game.world.id = "other";
  assert.equal(browserCheckpoint("invoice").read(), undefined);
  assert.equal(checkpoint.read(), "notice");
  assert.deepEqual([...saved], [["adventurers-ledger:reminders:world:player:invoice", "notice"]]);
});
