import test from "node:test";
import assert from "node:assert/strict";
import { group, act, treasure, approveAll, access, request } from "./shared-fixture.js";
import { createSharedQuote } from "../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import { sharedStage } from "../../../../scripts/domains/transactions/shared/split/shared-pending-core.js";
import { planSharedSettlement } from "../../../../scripts/domains/transactions/shared/shared-settlement-core.js";
import { sharedHistory } from "../../../../scripts/domains/reporting/shared-reports-core.js";
import {
  confirmedPayments,
  confirmedRewards,
} from "../../../../scripts/domains/reporting/statistics/statistics-core.js";
import { finishShared } from "../../../../scripts/runtime/shared/shared-settlement.js";

function exchange() {
  const draft = group({ split: true });

  draft.recipients = draft.recipients.slice(0, 2);
  draft.quote.rewards = [{ ...draft.quote.lines[0], amount: 20 }];

  return draft;
}

test("a disputed reward on an exchange uses its own index and cannot change the payment", () => {
  const draft = exchange();

  draft.quote.rewards.push(treasure().snapshot.rewards[2]);

  let record = createSharedQuote(draft);

  for (const { actorId, recipientId } of record.shares) {
    record = act(record, recipientId, "adjust", { actorId, changes: [{ index: 2, amount: 1 }] });
  }
  assert.equal(sharedStage(record), "excess");

  const mira = { actorId: "Mira", index: 2 };
  const aldren = { actorId: "Aldren", index: 2 };

  record = act(record, "Alice", "proposeRoll", mira);
  record = act(record, "Jo", "agreeRoll", aldren, { dice: [72, 72] });
  assert.equal(sharedStage(record), "reroll");
  record = act(record, "Jo", "reroll", aldren, { dice: [91, 48] });
  assert.deepEqual(record.awards, [{ index: 2, actorId: "Mira" }]);
  assert.deepEqual(
    record.shares.map((row) => row.amounts),
    [
      [50, 10, 1],
      [50, 10, 0],
    ],
  );
  assert.equal(sharedStage(approveAll(record)), "finalize");
});

function prepared() {
  const quote = approveAll(createSharedQuote(exchange()));
  const { record, plans } = planSharedSettlement(
    quote,
    request(quote, "finalize"),
    access("Alice"),
  );

  return { ...record, plans, issue: { timestamp: 1 } };
}

const lock = (key, task) => task();

function actors(wallets) {
  return {
    actor: (id) => wallets.get(id),
    freshActor: (id) => wallets.get(id),
    user: () => true,
    owns: () => true,
    isAuthority: () => true,
    verifySources: () => true,
    canApplyPayment: () => true,
    paymentState: (actorSource) => ({ actorSource, inventory: [] }),
    withIssuanceLock: lock,
    withActorLock: lock,
  };
}

function simulator(afterWrite) {
  let saved = prepared();
  const wallets = new Map(
    saved.shares.map(({ actorId }) => [actorId, { system: { crowns: 100 } }]),
  );
  const writes = [];

  function applyStep(actor, step) {
    assert.ok(saved.activeWrite);
    writes.push([step.before, step.after]);
    assert.equal(actor.system.crowns, step.before);
    if (writes.length !== 3 || afterWrite) actor.system.crowns = step.after;

    return writes.length !== 3;
  }

  function saveShared(record, revision) {
    assert.equal(revision, saved.revision);
    saved = structuredClone(record);

    return true;
  }

  return {
    ...actors(wallets),
    readShared: () => structuredClone(saved),
    captureGameTime: () => ({ worldSeconds: writes.length }),
    get saved() {
      return saved;
    },
    saveShared,
    applyStep,
    writes,
  };
}

for (const afterWrite of [false, true]) {
  test(
    "resume an exchange interrupted " +
      (afterWrite ? "after" : "before") +
      " the first credit without double counting",
    async () => {
      const world = simulator(afterWrite);

      await finishShared(world, world.saved, "start");
      assert.equal(world.saved.status, "review");
      assert.deepEqual(world.writes, [
        [100, 50],
        [100, 50],
        [50, 60],
      ]);
      assert.equal(confirmedRewards(sharedHistory([world.saved])).length, 0);
      await finishShared(world, world.saved, "check");

      const verified = world.saved;

      assert.equal(verified.status, "verified");
      await finishShared(world, verified, "resume");
      await finishShared(world, verified, "resume");
      assert.equal(world.saved.status, "paid");
      assert.equal(world.writes.length, afterWrite ? 4 : 5);
      assertReport(world);
    },
  );
}

function assertReport(world) {
  const history = sharedHistory([world.saved]);
  const payments = confirmedPayments(history);
  const rewards = confirmedRewards(history);

  assert.deepEqual(
    payments.map((row) => row.quantity),
    [50n, 50n],
  );
  assert.deepEqual(
    rewards.map((row) => row.quantity),
    [10n, 10n],
  );
  assert.equal(new Set([...payments, ...rewards].map((row) => row.transaction)).size, 1);

  const own = sharedHistory([world.saved], "Alice");

  assert.equal(confirmedPayments(own).length, 1);
  assert.equal(confirmedRewards(own).length, 1);
}
