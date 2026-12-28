import assert from "node:assert/strict";
import test from "node:test";
import {
  SharedStatus,
  SharedAction,
} from "../../../../scripts/domains/transactions/shared/shared-options-core.js";

test("shared records and player requests retain their serialized tokens", () => {
  assert.deepEqual(Object.values(SharedStatus), [
    "pending",
    "scheduled",
    "paused",
    "cancelled",
    "settling",
  ]);
  assert.deepEqual(Object.values(SharedAction), [
    "approve",
    "approveFor",
    "withdrawVote",
    "withdrawFor",
    "finalize",
    "chooseLoot",
    "rollLoot",
    "adjust",
    "resetBalance",
    "resetLoot",
    "setAutoBalance",
    "agreeRoll",
    "proposeRoll",
    "reroll",
    "acceptProposal",
    "declineProposal",
    "withdrawProposal",
  ]);
});
