import test from "node:test";
import assert from "node:assert/strict";
import { group, dinner, treasure } from "../transactions/shared/shared-fixture.js";
import { createSharedQuote } from "../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import { planActorShare } from "../../../scripts/domains/transactions/shared/shared-settlement-core.js";
import { sharedHistory } from "../../../scripts/domains/reporting/shared-reports-core.js";
import {
  confirmedPayments,
  confirmedRewards,
} from "../../../scripts/domains/reporting/statistics/statistics-core.js";
import { finishShared } from "../../../scripts/runtime/shared/shared-settlement.js";

function reports(record, viewer) {
  return sharedHistory([{ ...record, issue: { timestamp: 1 } }], viewer);
}

test("a single dinner joins four payments, retains both Actors for Jo and excludes a pass", () => {
  const record = dinner();

  record.movements = record.shares
    .filter((share) => share.state !== "passed")
    .map(({ actorId }) => ({ actorId, gameTime: { worldSeconds: 25 } }));

  const all = confirmedPayments(reports(record));

  assert.deepEqual(
    all.map((row) => row.quantity),
    [50n, 10n, 20n, 20n],
  );
  assert.equal(new Set(all.map((row) => row.transaction)).size, 1);

  const mine = confirmedPayments(reports(record, "Jo"));

  assert.deepEqual(
    mine.map((row) => row.snapshot.actorName),
    ["Aldren", "Elin"],
  );
  assert.deepEqual(confirmedPayments(reports(record, "Kai")), []);
  assert.deepEqual(reports(record, "Other"), []);
  assert.deepEqual(confirmedRewards(reports(record)), []);
});

test("legacy settled splits use the settlement time only when the transfer journal is absent", () => {
  const record = dinner();

  record.settled = { timestamp: 30, gameTime: { worldSeconds: 25 } };
  record.status = "review";
  assert.deepEqual(confirmedPayments(reports(record)), []);
  record.status = "paid";

  const mine = confirmedPayments(reports(record, "Jo"));

  assert.deepEqual(
    mine.map(({ quantity, time }) => [quantity, time]),
    [
      [10n, 25],
      [20n, 25],
    ],
  );
  assert.equal(confirmedPayments(reports(record)).length, 4);
  assert.deepEqual(confirmedPayments(reports(record, "Kai")), []);
  record.movements = [
    {
      actorId: mine[0].snapshot.actorId,
      gameTime: { worldSeconds: 20 },
      allocations: [{ index: 0, amount: 5 }],
    },
  ];

  const confirmed = confirmedPayments(reports(record));

  assert.deepEqual(
    confirmed.map(({ quantity, time }) => [quantity, time]),
    [[5n, 20]],
  );
});

test("legacy loot keeps the player's granted items and requires a known settlement date", () => {
  const record = treasure();

  record.status = "paid";
  record.shares[0].amounts = [200, 0, 1];
  assert.deepEqual(confirmedRewards(reports(record, "Alice")), []);
  record.settled = { timestamp: 30 };
  assert.deepEqual(confirmedRewards(reports(record, "Alice")), []);

  const received = confirmedRewards(reports(record, "Alice"), (event) => event.timestamp);

  assert.deepEqual(
    received.map((row) => [row.time, row.line.label, row.quantity]),
    [
      [30, "Crowns", 200n],
      [30, "Sword", 1n],
    ],
  );
  assert.deepEqual(confirmedPayments(reports(record, "Alice")), []);
});

function settlement() {
  const draft = group();

  draft.quote.lines.push({ kind: "actor", label: "Shillings", amount: 25, path: "system.silver" });

  const record = createSharedQuote(draft);
  const share = record.shares[0];

  share.amounts = [100, 25];

  const wallet = { system: { crowns: 200, silver: 100 } };
  const state = { actorSource: wallet, inventory: [] };
  const plan = planActorShare(share, record.snapshot, state);

  record.plans = [plan];
  record.status = "settling";

  return { record, wallet, state };
}

function actors(wallet, state) {
  return {
    actor: () => wallet,
    freshActor: () => wallet,
    user: () => true,
    owns: () => true,
    paymentState: () => state,
    verifySources: () => true,
    isAuthority: () => true,
    canApplyPayment: () => true,
  };
}

const lock = (key, task) => task();

function simulation(afterWrite) {
  const { record, wallet, state } = settlement();
  let saved = structuredClone(record),
    attempts = 0;

  return {
    withIssuanceLock: lock,
    withActorLock: lock,
    readShared: () => structuredClone(saved),
    saveShared: (next, expected) => {
      assert.equal(saved.revision, expected);
      saved = structuredClone(next);

      return true;
    },
    ...actors(wallet, state),
    captureGameTime: () => ({ worldSeconds: attempts }),
    applyStep: (actor, step) => {
      attempts++;
      assert.ok(saved.activeWrite);
      if (attempts === 2 && !afterWrite) return false;
      actor.system[step.path.split(".").at(-1)] = step.after;

      return attempts !== 2;
    },
    get saved() {
      return saved;
    },
    get attempts() {
      return attempts;
    },
  };
}

for (const after of [false, true]) {
  test(
    "recover a multi-currency write interrupted " + (after ? "after" : "before") + " the update",
    async () => {
      const repository = simulation(after);

      await finishShared(repository, repository.saved, "start");

      const uncertain = repository.saved;

      assert.equal(uncertain.status, "review");
      assert.deepEqual(
        confirmedPayments(reports(uncertain)).map((row) => row.quantity),
        [100n],
      );
      await finishShared(repository, uncertain, "resume");
      assert.equal(repository.attempts, 2);
      await finishShared(repository, uncertain, "check");
      assert.equal(repository.saved.status, "verified");

      const verified = repository.saved;

      await finishShared(repository, verified, "resume");
      await finishShared(repository, verified, "resume");
      assert.equal(repository.attempts, after ? 2 : 3);
      assert.equal(repository.saved.status, "paid");
      assert.deepEqual(
        confirmedPayments(reports(repository.saved)).map((row) => row.quantity),
        [100n, 25n],
      );
    },
  );
}

test("unrelated resource changes prevent a retry until reconciled", async () => {
  const repository = simulation(false);

  await finishShared(repository, repository.saved, "start");
  repository.actor().system.silver = 70;
  await finishShared(repository, repository.saved, "check");
  assert.equal(repository.saved.status, "review");
  assert.equal(repository.attempts, 2);
});

test("reward reporting uses the original indices when the Actor skips one stack", () => {
  const record = treasure();
  const share = record.shares[0];

  share.amounts = [200, 0, 1];

  const plan = planActorShare(
    share,
    record.snapshot,
    { actorSource: { system: { crowns: 0 } }, inventory: [] },
    () => "grant",
  );

  record.movements = plan.steps.map((step) => ({
    actorId: share.actorId,
    allocations: step.allocations,
    gameTime: { worldSeconds: 2 },
  }));

  const grants = confirmedRewards(reports(record));

  assert.deepEqual(
    grants.map((row) => row.line.label),
    ["Crowns", "Sword"],
  );
  assert.deepEqual(
    grants.map((row) => row.quantity),
    [200n, 1n],
  );
});
