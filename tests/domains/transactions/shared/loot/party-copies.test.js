import assert from "node:assert/strict";
import test from "node:test";
import { group, act, access, request, treasure, approveAll } from "../shared-fixture.js";
import { createSharedQuote } from "../../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import {
  sharedStage,
  reminderTargets,
} from "../../../../../scripts/domains/transactions/shared/split/shared-pending-core.js";
import {
  prepareLoot,
  currentLootAction,
  lootPool,
} from "../../../../../scripts/domains/transactions/shared/loot/party-loot-core.js";
import { advanceSharedQuote } from "../../../../../scripts/domains/transactions/shared/shared-negotiation-core.js";

function rings(amount = 3) {
  const draft = group({ split: true });

  draft.recipients = draft.recipients.slice(0, 3);
  draft.quote.lines = [];
  draft.quote.rewards = [{ ...treasure().snapshot.rewards[1], amount }];

  return prepareLoot(createSharedQuote(draft));
}

function choose(record, copy, ...amounts) {
  for (const [rank, amount] of amounts.entries()) {
    if (amount === null) continue;

    const { actorId, recipientId } = record.shares[rank];

    record = act(record, recipientId, "chooseLoot", { actorId, index: 0, copy, amount });
  }

  return record;
}

function roll(record, copy, ...scores) {
  const ticket = lootPool(record, { index: 0, copy }).rolling.ticket;

  for (const [rank, die] of scores.entries()) {
    if (!die) continue;

    const { actorId, recipientId } = record.shares[rank];

    record = act(record, recipientId, "rollLoot", { actorId, index: 0, copy, ticket }, { die });
  }

  return record;
}

const totals = (record) => record.shares.map((r) => r.amounts[0]);

for (const copy of [undefined, 1]) {
  test(`Need and Pass can change before the first score for ${copy ? "one copy" : "a single item"}`, () => {
    let record = rings(copy ? 2 : 1);

    if (copy) record = choose(record, 2, 1, 0, 1);

    const other = record.loot[1];

    record = choose(record, copy, 0, 1, 1);

    const ticket = record.loot[0].rolling.ticket;
    const stale = request(record, "rollLoot", { index: 0, actorId: "Vera", copy, ticket });
    const change = (amount) =>
      request(record, "chooseLoot", { index: 0, actorId: "Mira", copy, amount });

    assert.ok(currentLootAction(record, change(1)));
    record = choose(record, copy, 1);
    assert.equal(record.loot[0].rolling.entries.length, 3);
    assert.equal(currentLootAction(record, stale), false);
    record = choose(record, copy, 0, 0);
    assert.equal(record.loot[0].rolling, undefined);
    record = choose(record, copy, 1);
    record = roll(record, copy, 50);
    assert.equal(currentLootAction(record, change(0)), false);
    assert.equal(advanceSharedQuote(record, change(0), access("Alice")), null);
    record = roll(record, copy, null, null, 50);
    assert.equal(record.loot[0].rolling.round, 2);
    assert.equal(currentLootAction(record, change(0)), false);
    assert.deepEqual(record.loot[1], other);
  });
}

test("three copies have independent tickets, roll in any order and keep a single allocation", () => {
  let record = rings();

  for (const copy of [3, 1, 2]) record = choose(record, copy, 1, 1, 1);
  assert.equal(new Set(record.loot.map((p) => p.rolling.ticket)).size, 3);
  assert.deepEqual(totals(record), [3, 3, 3]);
  record = roll(record, 2, 65, 65, 21);
  record = roll(record, 3, 35, 21, 92);
  record = roll(record, 1, 76, 60, 31);
  assert.equal(sharedStage(record), "rolling");
  assert.deepEqual(totals(record), [2, 1, 2]);
  assert.equal(advanceSharedQuote(record, request(record, "approve"), access("Alice")), null);
  record = roll(JSON.parse(JSON.stringify(record)), 2, 76, 22);
  assert.deepEqual(
    record.rolls.map((r) => [r.copy, r.round, r.winner, r.scores.length]),
    [
      [2, 1, null, 3],
      [3, 1, "Vera", 3],
      [1, 1, "Mira", 3],
      [2, 2, "Mira", 2],
    ],
  );
  assert.deepEqual(totals(record), [2, 0, 1]);
  assert.equal(sharedStage(approveAll(record)), "finalize");
});

test("copies can resolve before other choices, all passes can be revised, and wins stay locked", () => {
  let record = choose(rings(), 1, 1, 1);

  record = choose(record, 2, 0, 1, 0);
  record = choose(record, 3, 1, 0, 1);
  record = roll(record, 3, 94, null, 10);
  assert.equal(sharedStage(record), "choosing");
  assert.deepEqual(reminderTargets(record), [{ recipientId: "Rowan", actorIds: ["Vera"] }]);
  record = choose(record, 1, null, null, 0);
  record = choose(record, 2, null, 0);
  record = roll(record, 1, 65, 98);
  assert.deepEqual(totals(record), [1, 1, 0]);
  assert.equal(sharedStage(record), "approval");
  assert.equal(sharedStage(approveAll(record)), "finalize");
  record = choose(record, 2, null, null, 1);
  assert.equal(sharedStage(record), "approval");
  assert.deepEqual(totals(record), [1, 1, 1]);

  const closed = request(record, "chooseLoot", { actorId: "Mira", index: 0, copy: 3, amount: 0 });

  assert.equal(advanceSharedQuote(record, closed, access("Alice")), null);
});

test("copies reject invalid choices, duplicate dice, swapped tickets and stale edits", () => {
  const original = rings();
  const fields = { index: 0, actorId: "Mira", amount: 1 };

  for (const extra of [{}, { copy: 0 }, { copy: 4 }, { copy: "1" }, { copy: 2, amount: 2 }]) {
    const action = request(original, "chooseLoot", { ...fields, ...extra });

    assert.equal(advanceSharedQuote(original, action, access("Alice")), null);
  }

  let record = choose(original, 1, 1);

  assert.equal(
    currentLootAction(record, request(original, "chooseLoot", { ...fields, copy: 1 })),
    false,
  );
  assert.equal(
    currentLootAction(record, request(original, "chooseLoot", { ...fields, copy: 2 })),
    true,
  );
  record = choose(choose(record, 1, null, 1, 1), 2, 1, 1, 1);

  const ticket = record.loot[0].rolling.ticket;
  const die = request(record, "rollLoot", { index: 0, actorId: "Mira", copy: 1, ticket });

  assert.equal(advanceSharedQuote(record, die, access("Alice")), null);
  assert.equal(advanceSharedQuote(record, { ...die, copy: 2 }, access("Alice", { die: 99 })), null);
  record = roll(record, 1, 32);
  assert.equal(currentLootAction(record, die), false);
  assert.equal(currentLootAction(record, { ...die, actorId: "Vera" }), true);
});

test("large stacks expose more copies on the first answer without waiting for other Actors", () => {
  let record = rings(Number.MAX_SAFE_INTEGER);
  const initial = record.loot.length;

  assert.ok(initial >= 3 && initial < 1000);
  record = choose(record, 1, 1);
  assert.equal(record.loot.at(-1).copy, initial + 1);
  record = choose(record, 1, null, 1);
  assert.equal(record.loot.length, initial + 1);
  record = choose(record, initial + 1, 0);
  assert.equal(record.loot.at(-1).copy, initial + 2);
  assert.equal(sharedStage(record), "choosing");
});
