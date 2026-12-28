import test from "node:test";
import assert from "node:assert/strict";
import { dinner } from "../../transactions/shared/shared-fixture.js";
import { historyEntries } from "../../../../scripts/domains/reporting/history/history-entries-core.js";
import { sharedHistory } from "../../../../scripts/domains/reporting/shared-reports-core.js";
import { sharedHistoryResult } from "../../../../scripts/domains/reporting/history/shared-history-core.js";

function report(record, viewer, fields = {}) {
  const invoices = sharedHistory([{ ...record, issue: { timestamp: 1 } }], viewer);
  const entries = historyEntries(invoices, fields, [], !viewer);

  assert.ok(entries.length <= 1);

  return entries.length && sharedHistoryResult(entries[0].invoices[0]);
}

test("History filters select one shared quote without narrowing the role's totals", () => {
  const record = { ...dinner(), status: "paid" };
  const filter = { actorId: "Elin", recipientId: "Jo", type: "shared" };
  const gm = report(record, null, filter);

  assert.equal(gm.payers, 4);
  assert.equal(gm.total, 5);
  assert.equal(gm.rows[0].amount, 100n);

  const mine = report(record, "Jo", filter);

  assert.deepEqual(
    mine.actors.map((actor) => actor.actorId),
    ["Aldren", "Elin"],
  );
  assert.equal(mine.rows[0].amount, 30n);
  assert.equal(report(record, "Kai").rows[0].amount, 0n);
  assert.equal(report(record, "Jo", { actorId: "Mira" }), 0);
  assert.equal(report(record, null, { ...filter, recipientId: "Alice" }), 0);
  assert.equal(report(record, "Outsider"), 0);
});

test("shared card keeps currency on both sides, exact fractions and item quantities separate", () => {
  const record = { ...dinner(), status: "paid" };
  const coin = { ...record.snapshot.lines[0], amount: 0.3, precision: 2 };

  record.snapshot.rewards = [coin, { kind: "item", label: "Seal", amount: 3 }];
  for (const actor of record.shares) {
    const quantity = actor.actorId === "Aldren" ? 1 : actor.actorId === "Elin" ? 2 : 0;

    actor.amounts.push(quantity / 10, quantity);
  }

  const mine = report(record, "Jo");

  assert.ok(mine.mixed);
  assert.deepEqual(
    mine.rows.map(({ side, amount }) => [side, amount]),
    [
      ["price", 30n],
      ["rewards", "0.3"],
      ["rewards", 3n],
    ],
  );
});

test("review card separates confirmed, uncertain and outstanding amounts for each viewer", () => {
  const record = { ...dinner(), status: "review" };

  record.movements = [
    { actorId: "Mira", complete: false, allocations: [{ index: 0, amount: 50 }] },
    { actorId: "Aldren", allocations: [{ index: 0, amount: 10 }] },
  ];
  record.activeWrite = { actorId: "Vera", index: 0 };
  record.plans = [{ actorId: "Vera", steps: [{ allocations: [{ index: 0, amount: 20 }] }] }];

  const [party] = report(record).rows;

  assert.equal(party.amount, 60n);
  assert.equal(party.expected, 100);
  assert.equal(party.uncertain, 20n);

  const [personal] = report(record, "Jo").rows;

  assert.equal(personal.amount, 10n);
  assert.equal(personal.expected, 30n);
  assert.equal(personal.uncertain, 0n);
  delete record.activeWrite;
  assert.equal(report(record).rows[0].uncertain, 0n);
});
