import assert from "node:assert/strict";
import test from "node:test";
import { access, act, approveAll, group, request, treasure } from "../shared-fixture.js";
import { prepareLoot } from "../../../../../scripts/domains/transactions/shared/loot/party-loot-core.js";
import { sharedHistoryResult } from "../../../../../scripts/domains/reporting/history/shared-history-core.js";
import { sharedStage } from "../../../../../scripts/domains/transactions/shared/split/shared-pending-core.js";
import { createSharedQuote } from "../../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import { advanceSharedQuote } from "../../../../../scripts/domains/transactions/shared/shared-negotiation-core.js";
import { planApprovedSplit } from "../../../../../scripts/domains/transactions/shared/shared-settlement-core.js";

function exchange(price = true) {
  const draft = group({ split: true });

  draft.recipients.length = 2;

  const coin = { ...draft.quote.lines[0], amount: 20 };

  draft.quote.rewards = [coin, treasure().snapshot.rewards[2]];
  if (!price) draft.quote.lines = [];

  return prepareLoot(createSharedQuote(draft));
}

function pass(record, index) {
  const { actorId, recipientId } = record.shares[index];

  return act(record, recipientId, "chooseLoot", {
    actorId,
    index: record.snapshot.lines.length + 1,
    amount: 0,
  });
}

function reward(record, index, amount) {
  const { actorId, recipientId } = record.shares[index];
  const changes = [{ index: record.snapshot.lines.length, amount }];

  return act(record, recipientId, "adjust", { actorId, changes });
}

function settle(record) {
  const approved = approveAll(record);
  const sourcesAvailable = ({ rewards }) => rewards.every((line) => !line.sourceId);

  return planApprovedSplit(approved, access("Jo", { sourcesAvailable }));
}

test("a pass still needs every response, and an unclaimed reward never waives payment", () => {
  const first = pass(exchange(), 0);

  assert.equal(sharedStage(first), "choosing");
  assert.equal(advanceSharedQuote(first, request(first, "approve"), access("Alice")), null);

  const ready = reward(pass(first, 1), 0, 0);

  assert.equal(sharedStage(ready), "approval");

  const changes = [{ index: 0, amount: 49 }];
  const short = act(ready, "Alice", "adjust", { actorId: "Mira", changes });

  assert.equal(sharedStage(short), "contributions");
  for (const blocked of [short, reward(ready, 0, 11)]) {
    assert.equal(advanceSharedQuote(blocked, request(blocked, "approve"), access("Alice")), null);
  }

  const { plans, record } = settle(ready);

  assert.deepEqual(
    plans.map((plan) => plan.lines[0].amount),
    [50, 50],
  );
  assert.deepEqual(
    plans.map((plan) => plan.rewards.map((term) => term.amount)),
    [[], [10]],
  );
  checkUnclaimedHistory(record);
});

test("GM-managed shares still allow passes and votes even if nothing is granted", () => {
  const zero = reward(reward(exchange(false), 0, 0), 1, 0);
  const locked = act(zero, "GM", "setAutoBalance", { enabled: true }, { isGM: true });
  const ready = pass(pass(locked, 0), 1);

  assert.equal(sharedStage(ready), "approval");

  const { plans, record } = settle(ready);

  assert.equal(record.status, "settling");
  assert.deepEqual(record.votes, ["Alice", "Jo"]);
  assert.deepEqual(plans, []);
});

function checkUnclaimedHistory(record) {
  const paid = { ...record, status: "paid" };
  const { rows } = sharedHistoryResult({ shared: paid, viewer: "Alice" });

  assert.deepEqual(
    rows.map((row) => row.partyAmount),
    [100n, 10n, 0n],
  );
  assert.deepEqual(
    record.snapshot.rewards.map((term) => term.amount),
    [20, 1],
  );
}
