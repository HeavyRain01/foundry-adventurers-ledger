import assert from "node:assert/strict";
import test from "node:test";
import { group, act, access, request, treasure } from "./shared-fixture.js";
import { createSharedQuote, sharedProgress } from "../../scripts/invoices/shared-quote-core.js";
import { sharedStage, reminderTargets } from "../../scripts/invoices/shared-pending-core.js";
import { currentLootAction } from "../../scripts/invoices/party-loot-core.js";
import { fundPrices } from "../../scripts/invoices/party-funding-core.js";
import { advanceSharedQuote } from "../../scripts/invoices/shared-negotiation-core.js";

function rings(withSword = false) {
  const draft = group({ split: true });
  draft.recipients = draft.recipients.slice(0, 3);
  draft.quote.lines = [];
  draft.quote.rewards = [{ ...treasure().snapshot.rewards[1], amount: 3 }];
  if (withSword) draft.quote.rewards.push(treasure().snapshot.rewards[2]);
  // Recreate the saved quantity-based format, including its original per-line tickets.
  const record = createSharedQuote(draft);
  record.loot = record.snapshot.rewards.map((_, index) => ({ index, answers: [] }));
  return record;
}
function choose(record, rank, amount, index = 0) {
  const { actorId, recipientId } = record.shares[rank];
  return act(record, recipientId, "chooseLoot", { actorId, index, amount });
}
function roll(record, rank, die, index = 0) {
  const { actorId, recipientId } = record.shares[rank];
  return act(
    record,
    recipientId,
    "rollLoot",
    { actorId, index, ticket: record.loot[index].rolling.ticket },
    { die },
  );
}

test("all Actors choose even if early requests already cover the stack", () => {
  let record = choose(choose(rings(), 0, 1), 1, 2);
  assert.equal(sharedStage(record), "choosing");
  assert.deepEqual(reminderTargets(record), [{ recipientId: "Rowan", actorIds: ["Vera"] }]);
  assert.equal(advanceSharedQuote(record, request(record, "approve"), access("Alice")), null);
  assert.equal(
    advanceSharedQuote(
      record,
      request(record, "adjust", { actorId: "Vera", changes: [{ index: 0, amount: 1 }] }),
      access("Rowan"),
    ),
    null,
  );
  record = choose(record, 2, 0);
  assert.equal(sharedStage(record), "approval");
  assert.equal(record.rolls.length, 0);
  record = choose(record, 2, 2);
  assert.equal(sharedStage(record), "rolling");
  checkDice(record);
});

function checkDice(record) {
  const req = request(record, "rollLoot", {
    actorId: "Mira",
    index: 0,
    ticket: record.loot[0].rolling.ticket,
    score: 100,
  });
  assert.equal(advanceSharedQuote(record, req, access("Alice")), null);
  assert.equal(advanceSharedQuote(record, req, access("Rowan", { die: 99 })), null);
  const next = roll(record, 0, 90);
  assert.equal(currentLootAction(next, req), false);
  assert.equal(currentLootAction(next, { ...req, actorId: "Vera" }), true);
  const second = roll(roll(next, 2, 40), 1, 50);
  assert.equal(sharedStage(second), "rolling");
  assert.equal(second.loot[0].rolling.copy, 2);
  assert.equal(currentLootAction(second, { ...req, actorId: "Vera" }), false);
  assert.deepEqual(
    second.loot[0].rolling.entries.map((row) => row.actorId),
    ["Aldren", "Vera"],
  );
}
test("a saved ranked contest finishes under the old rules, including a cutoff tie", () => {
  let record = choose(choose(choose(rings(), 0, 2), 1, 2), 2, 2);
  delete record.loot[0].rolling.copy;
  record = roll(roll(roll(record, 0, 88), 1, 54), 2, 54);
  assert.deepEqual(
    record.loot[0].rolling.entries.map((row) => row.actorId),
    ["Aldren", "Vera"],
  );
  assert.equal(record.loot[0].rolling.remaining, 1);
  record = roll(roll(record, 2, 99), 1, 92);
  assert.deepEqual(
    record.shares.map((row) => row.amounts[0]),
    [2, 0, 1],
  );
  assert.equal(record.rolls.length, 2);
  assert.equal(sharedStage(record), "approval");
  assert.equal(
    advanceSharedQuote(
      record,
      request(record, "chooseLoot", { actorId: "Mira", amount: 1, index: 0 }),
      access("Alice"),
    ),
    null,
  );
});
test("prices cap each wallet separately and leave an unfunded remainder", () => {
  const record = createSharedQuote(group({ split: true }));
  const cash = { Mira: 0, Aldren: 2, Vera: 50, Tomas: 50, Elin: 0 };
  const wallet = (actorId) => ({
    actorSource: { system: { crowns: cash[actorId] } },
    inventory: [],
  });
  fundPrices(record, wallet);
  assert.deepEqual(
    record.shares.map((row) => row.amounts[0]),
    [0, 2, 49, 49, 0],
  );
  cash.Tomas = 30;
  fundPrices(record, wallet);
  assert.equal(sharedProgress(record)[0].remaining, 18);
  assert.equal(sharedStage(record), "contributions");
  assert.equal("wallet" in record, false);
});

test("parallel items keep distinct contenders, tickets and winners across reconnect", () => {
  let record = rings(true);
  for (const [rank, quantity] of [2, 0, 2].entries()) record = choose(record, rank, quantity);
  record = roll(record, 0, 80);
  const sword = request(record, "chooseLoot", { actorId: "Aldren", index: 1, amount: 1 });
  for (const [rank, quantity] of [1, 1, 0].entries()) record = choose(record, rank, quantity, 1);
  assert.equal(currentLootAction(record, sword), false);
  const ticket = record.loot[0].rolling.ticket;
  const wrongItem = request(record, "rollLoot", { actorId: "Mira", index: 1, ticket });
  assert.equal(currentLootAction(record, wrongItem), false);
  record = roll(record, 1, 77, 1);
  record = JSON.parse(JSON.stringify(record));
  record = roll(record, 2, 47);
  assert.equal(sharedStage(record), "rolling");
  record = roll(roll(record, 2, 50), 0, 60);
  assert.deepEqual(record.rolls.at(-1).uncontested, { actorId: "Vera", amount: 1 });
  assert.deepEqual(reminderTargets(record), [{ recipientId: "Alice", actorIds: ["Mira"] }]);
  record = roll(record, 0, 10, 1);
  assert.deepEqual(
    record.shares.map((row) => row.amounts),
    [
      [2, 0],
      [0, 1],
      [1, 0],
    ],
  );
  assert.equal(sharedStage(record), "approval");
});

function threeDice(record, first, second, third) {
  return roll(roll(roll(record, 0, first), 1, second), 2, third);
}

test("three contenders requesting all three rings roll nine dice with one winner per copy", () => {
  let record = choose(choose(choose(rings(), 0, 3), 1, 3), 2, 3);
  record = threeDice(record, 91, 48, 82);
  assert.equal(sharedStage(record), "rolling");
  assert.equal(advanceSharedQuote(record, request(record, "approve"), access("Alice")), null);
  record = threeDice(record, 34, 62, 97);
  record = threeDice(record, 76, 68, 31);
  assert.deepEqual(
    record.rolls.map((r) => [r.copy, r.round, r.winner, r.scores.length]),
    [
      [1, 1, "Mira", 3],
      [2, 1, "Vera", 3],
      [3, 1, "Mira", 3],
    ],
  );
  assert.ok(record.rolls.every((r) => r.awards.length === 1 && r.awards[0].amount === 1));
  assert.deepEqual(
    record.shares.map((r) => r.amounts[0]),
    [2, 0, 1],
  );
  assert.deepEqual(
    record.awards.map((a) => a.amount),
    [2, 1],
  );
  assert.equal(sharedStage(record), "approval");
});

test("a tied copy keeps its number and restores eligible nonleaders on the next copy", () => {
  let record = choose(choose(choose(rings(), 0, 2), 1, 2), 2, 2);
  record = threeDice(record, 90, 12, 12);
  record = threeDice(record, 41, 98, 98);
  const { entries, copy, round, remaining } = record.loot[0].rolling;
  assert.deepEqual([copy, round, remaining], [2, 2, 2]);
  assert.deepEqual(
    entries.map((r) => r.actorId),
    ["Aldren", "Vera"],
  );
  const stale = request(record, "rollLoot", {
    actorId: "Vera",
    ticket: record.loot[0].rolling.ticket,
    index: 0,
  });
  record = roll(roll(record, 1, 18), 2, 18);
  assert.equal(currentLootAction(record, stale), false);
  record = roll(roll(JSON.parse(JSON.stringify(record)), 2, 60), 1, 77);
  assert.equal(record.loot[0].rolling.copy, 3);
  assert.equal(record.loot[0].rolling.round, 1);
  record = threeDice(record, 19, 34, 51);
  assert.deepEqual(
    record.shares.map((r) => r.amounts[0]),
    [1, 1, 1],
  );
  assert.equal(sharedStage(record), "approval");
});
