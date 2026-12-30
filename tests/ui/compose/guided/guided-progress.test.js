import assert from "node:assert/strict";
import test from "node:test";
import {
  progressFor,
  destination,
} from "../../../../scripts/ui/compose/guided/guided-progress-core.js";
import { routeFor } from "../../../../scripts/ui/compose/guided/guided-core.js";

const charge = routeFor("charge", false);
const exchange = routeFor("exchange", true);
const valid = new Map();

test("going back keeps the furthest reached step but never unlocks untouched steps", () => {
  const visited = progressFor(null, exchange, "presentation", valid);
  const progress = progressFor(visited, exchange, "recipients", valid);

  assert.equal(destination(progress, valid, "recipients", "presentation"), "presentation");
  assert.equal(progress.reached.has("delivery"), false);
  assert.equal(progress.reached.has("review"), false);
});

test("inserted steps must be visited in order even if they have defaults", () => {
  let progress = progressFor(null, charge, "review", valid);

  progress = progressFor(progress, exchange, "recipients", valid);
  assert.deepEqual([...progress.attention], ["inputs", "rewards"]);
  for (const step of ["inputs", "rewards"]) {
    assert.equal(destination(progress, valid, "recipients", "review"), step);
    progress = progressFor(progress, exchange, step, valid);
  }
  assert.equal(destination(progress, valid, "rewards", "review"), "review");
  progress = progressFor(progress, charge, "quote", valid);
  assert.deepEqual([...progress.reached], charge);
});

test("a changed delivery blocks Review until corrected and earlier steps remain available", () => {
  const visited = progressFor(null, charge, "review", valid);
  const invalid = new Map([["delivery", {}]]);
  const progress = progressFor(visited, charge, "recipients", invalid);

  assert.deepEqual([...progress.attention], ["delivery"]);
  assert.equal(destination(progress, invalid, "recipients", "review"), "delivery");
  assert.equal(destination(progress, invalid, "recipients", "presentation"), "presentation");

  const correcting = progressFor(progress, charge, "delivery", invalid);

  assert.equal(correcting.attention.has("delivery"), true);

  const fixed = progressFor(correcting, charge, "delivery", valid);

  assert.equal(fixed.attention.size, 0);
  assert.equal(destination(fixed, valid, "delivery", "review"), "review");
});
