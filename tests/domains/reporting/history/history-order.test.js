import assert from "node:assert/strict";
import { test } from "node:test";
import { orderHistory } from "../../../../scripts/domains/reporting/history/history-order-core.js";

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

test("paused game time breaks ties by first issue time, then by ID", () => {
  const cards = [
    { id: "a", invoices: [issue(40, 0, 100), issue(10, 0, 200)] },
    { id: "z", invoices: [issue(30, 0, 50)] },
    { id: "b", invoices: [issue(30, 0, 60)] },
    { id: "later-game", invoices: [issue(5, 1, 10)] },
  ];
  const { shown } = orderHistory(cards, "game");

  assert.deepEqual(
    shown.map(({ entry }) => entry.id),
    ["later-game", "b", "z", "a"],
  );
});

test("issue clocks order grouped and regular cards independently of later activity", () => {
  const cards = [
    { id: "legacy", invoices: [{}] },
    { id: "unsent", type: "mass", invoices: [], record: { dueSeconds: 0, next: "Epoch" } },
    { id: "mass", invoices: [issue(30, -12, 100), issue(10, undefined, 80)] },
    { id: "regular", invoices: [issue(7, 4, 200)] },
    { id: "real-only", invoices: [issue(22, undefined, 90)] },
  ];
  const ids = (result) => result.shown.map(({ entry }) => entry.id);

  assert.deepEqual(ids(orderHistory(cards, "real", true)), [
    "regular",
    "mass",
    "real-only",
    "legacy",
    "unsent",
  ]);
  assert.deepEqual(ids(orderHistory(cards, "game", true)), ["mass", "regular"]);

  const game = orderHistory(cards, "game");

  assert.deepEqual(ids(game), ["regular", "mass"]);
  assert.equal(game.excluded, 3);

  const real = orderHistory(cards, "real");

  assert.deepEqual(ids(real), ["real-only", "mass", "regular", "legacy", "unsent"]);
  assert.deepEqual(real.shown[1].dates, game.shown[1].dates);
  assert.equal(real.excluded, 0);
});
