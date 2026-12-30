import assert from "node:assert/strict";
import test from "node:test";
import { changedLines } from "../../../../scripts/ui/blocks/revision-history/revision-lines-core.js";

test("Revision rows reserve unchanged duplicates and pair by source across reordering", () => {
  const coin = { tender: "gp", amount: 5 };
  const formula = { tender: "gp", parameter: "Rollerz" };
  const item = { item: { match: { type: "source", value: "Item.a" } }, amount: 1 };
  const more = { ...item, amount: 3 };

  assert.deepEqual(changedLines([coin, item, more], [more, formula, { ...item, amount: 2 }]), [
    [coin, formula],
    [item, { ...item, amount: 2 }],
  ]);
  assert.deepEqual(changedLines([coin, item], [item, coin]), []);
});

test("Replacing an item yields a removal and an addition", () => {
  const old = { uuid: "Item.a", amount: 1 };
  const added = { uuid: "Item.b", amount: 1 };

  assert.deepEqual(changedLines([old], [added]), [
    [old, undefined],
    [undefined, added],
  ]);
});
