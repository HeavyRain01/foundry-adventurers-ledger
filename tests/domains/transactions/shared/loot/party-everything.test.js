import assert from "node:assert/strict";
import test from "node:test";
import { group, act, access, request, treasure, approveAll } from "../shared-fixture.js";
import { createSharedQuote } from "../../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import { advanceSharedQuote } from "../../../../../scripts/domains/transactions/shared/shared-negotiation-core.js";
import { sharedStage } from "../../../../../scripts/domains/transactions/shared/split/shared-pending-core.js";
import { prepareLoot } from "../../../../../scripts/domains/transactions/shared/loot/party-loot-core.js";
import {
  allLootChoices,
  currentLootAction,
} from "../../../../../scripts/domains/transactions/shared/loot/party-choices-core.js";

function rewards(count = 2, amount = 3) {
  const draft = group({ split: true });

  draft.recipients.length = count;

  const [coin, potion, sword] = treasure().snapshot.rewards;

  draft.quote.rewards = [coin, { ...potion, amount }, sword];

  return prepareLoot(createSharedQuote(draft));
}

function everything(record, actorId, need) {
  return { actorId, choices: allLootChoices(record, actorId, need) };
}

test("Need everything replaces earlier answers only for the chosen Actor", () => {
  let record = rewards(5);
  const original = structuredClone(record.shares);
  const first = { actorId: "Aldren", index: 2, copy: 1, amount: 0 };

  record = act(record, "Jo", "chooseLoot", first);

  const fields = everything(record, "Aldren", true);
  const action = request(record, "chooseLoot", fields);

  assert.equal(advanceSharedQuote(record, action, access("Alice")), null);
  record = act(record, "Jo", "chooseLoot", fields);
  assert.deepEqual(record.shares[1].amounts, [20, 100, 3, 1]);
  assert.deepEqual(
    record.shares.filter((s) => s.actorId !== "Aldren"),
    original.filter((s) => s.actorId !== "Aldren"),
  );
  assert.deepEqual(allLootChoices(record, "Aldren", true), []);
  assert.deepEqual(record.votes, []);
  assert.equal(currentLootAction(record, action), false);
  record = act(record, "Jo", "chooseLoot", first);
  assert.deepEqual(record.shares[1].amounts, [20, 100, 2, 1]);
  assert.deepEqual(allLootChoices(record, "Aldren", true), [{ index: 2, copy: 1, amount: 1 }]);
});

test("Pass everything allows unclaimed items and a later change clears approval", () => {
  let record = rewards();
  const concurrent = request(record, "chooseLoot", everything(record, "Aldren", false));

  record = act(record, "Alice", "chooseLoot", everything(record, "Mira", false));
  assert.ok(currentLootAction(record, concurrent));
  record = act(record, "Jo", "chooseLoot", everything(record, "Aldren", false));
  assert.equal(sharedStage(record), "approval");
  assert.equal(sharedStage(approveAll(record)), "finalize");
  record = act(record, "Jo", "approve");
  record = act(record, "Alice", "chooseLoot", everything(record, "Mira", true));
  assert.deepEqual(record.votes, []);
  assert.equal(sharedStage(record), "approval");
});

test("A first score rejects stale batches and keeps that copy out of later ones", () => {
  let record = rewards();

  record = act(record, "Alice", "chooseLoot", everything(record, "Mira", true));
  record = act(record, "Jo", "chooseLoot", everything(record, "Aldren", true));

  const fields = everything(record, "Mira", false);
  const stale = request(record, "chooseLoot", fields);
  const ticket = record.loot[1].rolling.ticket;

  record = act(
    record,
    "Jo",
    "rollLoot",
    { actorId: "Aldren", index: 2, copy: 2, ticket },
    { die: 71 },
  );
  assert.equal(currentLootAction(record, stale), false);

  const before = structuredClone(record);

  assert.equal(
    advanceSharedQuote(record, request(record, "chooseLoot", fields), access("Alice")),
    null,
  );
  assert.deepEqual(record, before);
  record = act(record, "Alice", "chooseLoot", everything(record, "Mira", false));
  assert.deepEqual(record.loot[1], before.loot[1]);
  assert.deepEqual(record.shares[0].amounts, [50, 250, 1, 0]);
  assert.equal(record.loot.filter((pool) => pool.rolling).length, 1);
});

test("Invalid or repeated targets cannot partly save", () => {
  const record = rewards();
  const fields = everything(record, "Mira", false);
  const first = fields.choices[0];

  for (const extra of [
    first,
    null,
    { ...first, copy: 99 },
    { index: 1, amount: 0 },
    { index: 3, amount: 2 },
  ]) {
    const action = request(record, "chooseLoot", { ...fields, choices: [first, extra] });

    assert.equal(advanceSharedQuote(record, action, access("Alice")), null);
  }
  assert.ok(record.loot.every((pool) => !pool.answers.length));
});

test("Newly revealed copies remain unanswered until the next click", () => {
  let record = rewards(2, Number.MAX_SAFE_INTEGER);
  const fields = everything(record, "Mira", false);

  assert.equal(fields.choices.length, 101);
  record = act(record, "Alice", "chooseLoot", fields);

  const next = allLootChoices(record, "Mira", false);

  assert.equal(next.length, 100);
  assert.equal(next[0].copy, 101);
  assert.equal(sharedStage(record), "choosing");
});
