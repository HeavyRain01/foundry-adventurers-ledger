import assert from "node:assert/strict";
import { test } from "node:test";
import { orderHistory } from "../../scripts/invoices/history-order-core.js";

function issue(timestamp, worldSeconds, lastActivity) {
  const gameTime = Number.isFinite(worldSeconds) && { worldSeconds, display: String(worldSeconds) };
  return {
    history: {
      version: 1,
      events: [
        { type: "created", timestamp, gameTime },
        { type: "fulfilled", timestamp: lastActivity },
      ],
    },
  };
}

test("issue clocks order grouped and scheduled cards independently of later activity", () => {
  const cards = [
    { id: "legacy", invoices: [{}] },
    { id: "unsent", type: "scheduled", invoices: [], record: { dueSeconds: 0, next: "Epoch" } },
    { id: "mass", invoices: [issue(30, -12, 100), issue(10, undefined, 80)] },
    { id: "regular", invoices: [issue(7, 4, 200)] },
    { id: "real-only", invoices: [issue(22, undefined, 90)] },
  ];
  const ids = (result) => result.shown.map(({ entry }) => entry.id);
  const game = orderHistory(cards, "game");
  assert.deepEqual(ids(game), ["regular", "unsent", "mass"]);
  assert.equal(game.excluded, 2);
  const real = orderHistory(cards, "real");
  assert.deepEqual(ids(real), ["real-only", "mass", "regular", "legacy", "unsent"]);
  assert.deepEqual(real.shown[1].dates, game.shown[2].dates);
  assert.equal(real.excluded, 0);
});
