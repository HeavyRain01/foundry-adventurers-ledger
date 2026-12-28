import assert from "node:assert/strict";
import test from "node:test";
import {
  replayShared,
  pendingResponse,
} from "../../../../scripts/domains/transactions/shared/shared-replay-service.js";
import { prepareLoot } from "../../../../scripts/domains/transactions/shared/loot/party-loot-core.js";
import { createSharedQuote } from "../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import { fixture } from "./shared-service-fixture.js";
import { group, act, request, treasure } from "./shared-fixture.js";

test("replay skips consumed loot choices before locking but keeps independent answers", () => {
  const draft = group({ split: true });

  draft.quote.rewards = treasure().snapshot.rewards;

  const record = prepareLoot(createSharedQuote(draft));
  const choice = { actorId: "Mira", index: 2, copy: 1, amount: 0 };
  const current = act(record, "Alice", "chooseLoot", choice);
  const old = request(record, "chooseLoot", choice);

  assert.equal(pendingResponse(current, old), false);
  assert.equal(pendingResponse(current, { ...old, actorId: "Aldren" }), true);
  assert.equal(pendingResponse(current, { ...old, type: "rollLoot" }), false);
  assert.equal(pendingResponse(current, request(record, "pass")), false);
});

test("a busy quote defers only its own responses and retry cannot apply an offer twice", async () => {
  const world = fixture(createSharedQuote(group()));
  const offer = request(world.current, "offer", { actorId: "Mira", amounts: [50] });
  const busy = { ...offer, quoteId: "locked" };
  const locks = [];

  world.repository.tryIssuanceLock = async (scope, task) => {
    locks.push(scope);
    if (scope === "shared:locked") return false;
    await task();

    return true;
  };

  const receive = (service, message) => service.submit(message, "Alice");
  const pending = await replayShared(world.repository, [busy, offer, busy], receive);

  assert.deepEqual(locks, ["shared:locked", "shared:dinner"]);
  assert.deepEqual(pending, [busy, busy]);
  assert.equal(world.writes.length, 1);
  world.current = createSharedQuote(group({ id: "locked" }));
  world.repository.tryIssuanceLock = async (_, task) => {
    await task();

    return true;
  };
  assert.deepEqual(await replayShared(world.repository, pending, receive), []);
  assert.equal(world.writes.length, 2);
  assert.deepEqual(world.current.shares[0].amounts, [50]);
});

test("recovery propagates real failures and stops on loss of authority", async () => {
  const world = fixture();
  const fail = async () => {
    throw Error("Read failed");
  };

  await assert.rejects(replayShared(world.repository, [1], fail), /Read failed/);
  world.active = false;
  assert.deepEqual(await replayShared(world.repository, [1], fail), []);
});
