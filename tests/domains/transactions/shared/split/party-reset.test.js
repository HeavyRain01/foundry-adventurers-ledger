import test from "node:test";
import assert from "node:assert/strict";
import { group, access, act, request, treasure } from "../shared-fixture.js";
import { createSharedQuote } from "../../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import { createSharedQuoteService } from "../../../../../scripts/domains/transactions/shared/shared-quote-service.js";
import { advanceSharedQuote } from "../../../../../scripts/domains/transactions/shared/shared-negotiation-core.js";
import {
  currentLootAction,
  lootPool,
  prepareLoot,
} from "../../../../../scripts/domains/transactions/shared/loot/party-loot-core.js";
import {
  sharedStage,
  reminderTargets,
} from "../../../../../scripts/domains/transactions/shared/split/shared-pending-core.js";

const gm = { isGM: true, userName: "Alex" };
const first = { index: 2, copy: 1 };
const second = { index: 2, copy: 2 };
const sword = { index: 3 };

function quote(amount = 2) {
  const draft = group({ split: true });

  draft.recipients.length = 2;

  const [coins, potion, blade] = treasure().snapshot.rewards;

  draft.quote.rewards = [coins, { ...potion, amount }, blade];

  return prepareLoot(createSharedQuote(draft));
}

function choose(record, target) {
  for (const { recipientId, actorId } of record.shares) {
    record = act(record, recipientId, "chooseLoot", { ...target, actorId, amount: 1 });
  }

  return record;
}

function score(record, target, dice) {
  const { ticket } = lootPool(record, target).rolling;

  for (const [position, die] of dice.entries()) {
    const { recipientId, actorId } = record.shares[position];

    record = act(record, recipientId, "rollLoot", { ...target, ticket, actorId }, { die });
  }

  return record;
}

test("resetting one copy preserves the other awards, prices and currency and invalidates consent", () => {
  let record = quote();

  for (const target of [second, first, sword]) {
    record = score(choose(record, target), target, [92, 3]);
  }
  record = act(record, "GM", "approveFor", { recipientId: "Jo" }, gm);
  record.approvedAt = [{ userId: "Jo", timestamp: 123 }];

  const next = act(record, "GM", "resetLoot", first, gm);

  assert.equal(sharedStage(next), "choosing");
  assert.deepEqual(
    next.shares.map((row) => row.amounts),
    [
      [50, 250, 1, 1],
      [50, 250, 0, 0],
    ],
  );
  assert.deepEqual(next.rolls, [record.rolls[0], record.rolls[2]]);
  assert.deepEqual(next.awards, [record.awards[0], record.awards[2]]);
  assert.deepEqual(next.votes, []);
  assert.deepEqual(next.proxies, []);
  assert.deepEqual(next.approvedAt, []);
  assert.deepEqual(next.lootResets[0].rolls, [record.rolls[1]]);
  assert.equal(next.lootResets[0].userName, "Alex");
  assert.equal(next.lootResets[0].userId, "GM");
  assert.deepEqual(lootPool(next, first), { ...first, answers: [], resetRevision: next.revision });
  assert.equal(reminderTargets(next).length, 2);
  assert.equal(advanceSharedQuote(next, request(next, "approve"), access("Alice")), null);
  verifyNewWinner(next);
});

function verifyNewWinner(next) {
  const rerolled = score(choose(next, first), first, [14, 73]);

  assert.equal(sharedStage(rerolled), "approval");
  assert.equal(lootPool(rerolled, first).winner, "Aldren");
  assert.equal(rerolled.lootResets[0].rolls[0].winner, "Mira");
  assert.equal(act(rerolled, "GM", "resetLoot", first, gm).lootResets.length, 2);
}

test("only a current GM can reset a recorded die in a pending distribution", () => {
  const ready = choose(quote(), first);
  const manager = access("GM", gm);

  assert.equal(advanceSharedQuote(ready, request(ready, "resetLoot", first), manager), null);

  const record = score(ready, first, [75, 30]);
  const reset = request(record, "resetLoot", first);

  assert.equal(advanceSharedQuote(record, { ...reset, isGM: true }, access("Alice")), null);
  for (const changes of [
    { actingFor: "Jo" },
    { copy: undefined },
    { copy: 2 },
    { index: 0 },
    { revision: 0 },
  ])
    assert.equal(advanceSharedQuote(record, { ...reset, ...changes }, manager), null);
  for (const status of ["settling", "paid", "cancelled", "review", "verified"])
    assert.equal(advanceSharedQuote({ ...record, status }, reset, manager), null);

  const next = advanceSharedQuote(record, reset, manager);

  assert.equal(advanceSharedQuote(next, reset, manager), null);
  assert.equal(advanceSharedQuote(next, request(next, "resetLoot", first), manager), null);
});

test("reset archives ties and partial dice, rejects old tickets and only invalidates answers on this item", () => {
  const ready = choose(quote(), sword);
  const tied = score(ready, sword, [11, 11]);
  const rolling = score(tied, sword, [87]);
  const pending = request(rolling, "rollLoot", {
    ...sword,
    ticket: lootPool(rolling, sword).rolling.ticket,
    actorId: "Aldren",
  });
  const pass = request(rolling, "chooseLoot", { ...sword, actorId: "Mira", amount: 0 });
  const next = act(rolling, "GM", "resetLoot", sword, gm);
  const [tie, partial] = next.lootResets[0].rolls;

  assert.equal(tie.winner, null);
  assert.equal(partial.round, 2);
  assert.deepEqual(partial.scores, [{ actorId: "Mira", score: 87 }]);
  assert.equal(partial.partial, true);
  assert.deepEqual(next.rolls, []);
  assert.equal(currentLootAction(next, pending), false);
  assert.equal(currentLootAction(next, pass), false);
  assert.equal(currentLootAction(next, { ...pass, ...first }), true);
  assert.equal(currentLootAction(next, { ...pass, revision: next.revision }), true);
  verifyRetiredTicket(next, pending);
});

function verifyRetiredTicket(next, pending) {
  const restarted = choose(next, sword);

  assert.equal(lootPool(restarted, sword).rolling.round, 1);
  assert.equal(currentLootAction(restarted, pending), false);
  assert.equal(
    advanceSharedQuote(
      restarted,
      { ...pending, revision: restarted.revision },
      access("Jo", { die: 99 }),
    ),
    null,
  );
}

test("reopening a copy does not reveal an extra copy in a large stack", () => {
  const record = score(choose(quote(200), first), first, [91, 18]);
  const next = choose(act(record, "GM", "resetLoot", first, gm), first);

  assert.equal(next.loot.length, record.loot.length);
});

test("only a committed GM reset posts a notice, even when the roll is incomplete", async () => {
  let saved = score(choose(quote(), first), first, [32]);
  const notices = [];
  let writable = false;
  const service = createSharedQuoteService({
    isAuthority: () => true,
    withIssuanceLock: (scope, task) => task(),
    access: (id) => access(id, id === "GM" ? gm : {}),
    readShared: () => structuredClone(saved),
    saveShared: (record) => writable && (saved = structuredClone(record)),
    postLootReset: (record, reset) => {
      assert.equal(saved.revision, reset.revision);
      notices.push(reset);
    },
  });
  const reset = request(saved, "resetLoot", first);

  assert.equal(await service.submit(reset, "GM"), null);
  writable = true;
  assert.equal(await service.submit(reset, "Alice"), null);
  assert.deepEqual(notices, []);
  await service.submit(reset, "GM");
  assert.equal(await service.submit(reset, "GM"), null);

  const choice = request(saved, "chooseLoot", { ...first, actorId: "Mira", amount: 1 });

  await service.submit(choice, "Alice");
  assert.equal(notices.length, 1);
  assert.deepEqual(notices, saved.lootResets);
});

test("a saved quantity contest restarts as a single stack and archives all its rounds", () => {
  const stack = { index: first.index };
  let record = quote();

  record.loot = [{ ...stack, answers: [] }, lootPool(record, sword)];
  for (const { recipientId, actorId } of record.shares) {
    record = act(record, recipientId, "chooseLoot", { ...stack, actorId, amount: 2 });
  }
  record = score(record, stack, [72, 43]);
  record = score(record, stack, [8, 24]);
  assert.equal(
    advanceSharedQuote(record, request(record, "resetLoot", first), access("GM", gm)),
    null,
  );

  const next = act(record, "GM", "resetLoot", stack, gm);

  assert.deepEqual(
    next.lootResets[0].rolls.map((row) => row.copy),
    [1, 2],
  );
  assert.deepEqual(next.awards, []);
  assert.deepEqual(next.rolls, []);
  assert.deepEqual(
    next.shares.map((row) => row.amounts[stack.index]),
    [0, 0],
  );
  assert.equal(next.loot.length, 2);
});

test("resetting the currency split preserves rolls, choices and item awards", () => {
  const rolled = score(choose(quote(), first), first, [90, 12]);
  const next = act(rolled, "GM", "resetBalance", {}, gm);

  assert.deepEqual(next.rolls, rolled.rolls);
  assert.deepEqual(next.awards, rolled.awards);
  assert.deepEqual(next.loot, rolled.loot);
  assert.deepEqual(next.shares[0].amounts, [50, 250, 1, 0]);
});
