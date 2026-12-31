import assert from "node:assert/strict";
import test from "node:test";
import { acceptance, paymentFixture, goldPrice } from "../invoices/payment-fixture.js";
import { createSnapshot } from "../../../../scripts/domains/transactions/invoices/invoice-core.js";
import { confirmedPayments } from "../../../../scripts/domains/reporting/statistics/statistics-core.js";
import { historyTotals } from "../../../../scripts/domains/reporting/history/history-totals-core.js";
import {
  paymentSelection,
  roundedTip,
  tipBreakdown,
  tipTerms,
} from "../../../../scripts/domains/transactions/settlement/payment-tip-core.js";
import { group, act, access, approveAll } from "../shared/shared-fixture.js";
import { createSharedQuote } from "../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import { planApprovedSplit } from "../../../../scripts/domains/transactions/shared/shared-settlement-core.js";
import { sharedStage } from "../../../../scripts/domains/transactions/shared/split/shared-pending-core.js";
import {
  partyTip,
  offerTipImpact,
} from "../../../../scripts/domains/transactions/shared/split/party-tip-core.js";

const gold = { ...goldPrice, kind: "actor", label: "Gold" };
const tip = { version: 1, amounts: [2] };
const response = { ...acceptance, tip };

function bill(options) {
  const fixture = paymentFixture(options);

  fixture.invoice.snapshot = createSnapshot({
    actor: fixture.actor,
    recipient: { id: "payer" },
    lines: [gold],
    currencyPolicy: { mode: "off" },
  });

  return fixture;
}

test("percentage presets floor to spendable pieces in each independent currency", () => {
  assert.equal(roundedTip({ amount: 25 }, 10), 2);
  assert.equal(roundedTip({ amount: 7.5, precision: 0.25 }, 15), 1);

  const sparse = { amount: 30, pieceMinimums: [0, 5] };

  assert.equal(roundedTip(sparse, 10), 2);
  assert.equal(tipBreakdown([sparse], [3]), null);
  assert.equal(tipBreakdown([gold, { amount: 3, precision: 0.5 }], [1, 0.25]), null);
});

test("only untouched full monetary payments allow an exact tip, without changing Items", () => {
  const { invoice } = bill();
  const item = { kind: "item", amount: 1 };

  invoice.snapshot.lines.push(item);
  assert.deepEqual(paymentSelection(invoice, undefined, tip).lines, [{ ...gold, amount: 7 }, item]);
  assert.equal(paymentSelection(invoice, [5, 1], tip), null);
  for (const amount of [-1, 0, 0.1, "2", null, Number.MAX_SAFE_INTEGER, Infinity])
    assert.equal(paymentSelection(invoice, undefined, { version: 1, amounts: [amount] }), null);
  assert.equal(paymentSelection(invoice, undefined, { version: 2, amounts: [1] }), null);
  invoice.contributions = [{ amounts: [1, 0] }];
  assert.equal(paymentSelection(invoice, undefined, tip), null);
  assert.deepEqual(tipTerms({ lines: [item] }), []);
  assert.deepEqual(tipTerms({ lines: [], rewards: [gold] }), []);
});

test("the GM rechecks the combined amount and author before any write", async () => {
  const { service, state } = bill({ balance: 6 });

  await service.enqueue({ ...response, authorId: "other" });
  assert.equal(state().status, "pending");
  await service.enqueue(response);
  assert.deepEqual(state(), { status: "insufficient", balance: 6, deductions: 0 });
});

test("an interrupted full payment preserves one tip without inflating the original price", async () => {
  let interrupt = true;
  const { service, invoice, state } = bill({
    beforeOutcome(next) {
      if (next.status === "paid" && interrupt) {
        interrupt = false;
        throw Error("interrupt");
      }
    },
  });

  await assert.rejects(service.enqueue(response), /interrupt/);
  assert.deepEqual(
    confirmedPayments([invoice], () => 1),
    [],
  );
  await service.enqueue({ ...response, tip: undefined });
  await service.enqueue(response);
  assert.deepEqual(state(), { status: "paid", balance: 3, deductions: 1 });
  assert.deepEqual(invoice.payment.tip, tip);
  assert.deepEqual(invoice.contributions[0].amounts, [5]);
  assert.equal(invoice.snapshot.lines[0].amount, 5);
  assert.equal(
    confirmedPayments([invoice], () => 1).reduce((sum, row) => sum + row.quantity, 0n),
    7n,
  );

  const totals = historyTotals([invoice], true);

  assert.equal([...totals.paid.values()][0].amount, 7n);
  assert.equal([...totals.price.values()][0].amount, 5n);
  assert.equal(totals.remaining.size, 0);
});

test("a party tip needs approval for every player and preserves each Actor's debit", () => {
  const record = createSharedQuote(group({ split: true }));
  const proposed = act(record, "Jo", "adjust", {
    actorId: "Elin",
    changes: [{ index: 0, amount: 30 }],
  });
  const approved = approveAll(proposed);
  const context = access("Jo", { sourcesAvailable: () => true });

  assert.equal(planApprovedSplit({ ...approved, proxies: [{ recipientId: "Jo" }] }, context), null);

  const result = planApprovedSplit(approved, context);

  assert.deepEqual(result.record.tip, { version: 1, amounts: [10] });
  assert.deepEqual(
    result.plans.map((plan) => plan.lines[0].amount),
    [20, 20, 20, 20, 30],
  );
  assert.equal(result.record.snapshot.lines[0].amount, 100);
});

test("a GM can withdraw and recast the last tipped vote for a player with two Actors", () => {
  const record = createSharedQuote(group({ split: true }));
  const proposed = act(record, "Jo", "adjust", {
    actorId: "Elin",
    changes: [{ index: 0, amount: 30 }],
  });
  const fields = { recipientId: "Jo" };
  const gm = { isGM: true, sourcesAvailable: () => true };
  const first = act(proposed, "GM", "approveFor", fields, gm);
  const withdrawn = act(first, "GM", "withdrawFor", fields, gm);

  assert.deepEqual(withdrawn.votes, []);
  assert.deepEqual(withdrawn.proxies, []);

  const others = ["Alice", "Kai", "Rowan"].reduce(
    (split, userId) => act(split, userId, "approve"),
    withdrawn,
  );
  const last = act(others, "GM", "approveFor", fields, gm);
  const result = planApprovedSplit(last, access("GM", gm));

  assert.deepEqual(result.record.proxies, [{ recipientId: "Jo", gmId: "GM" }]);
  assert.deepEqual(result.record.tip.amounts, [10]);
  assert.deepEqual(
    result.plans.map((plan) => plan.lines[0].amount),
    [20, 20, 20, 20, 30],
  );
});

test("offer impact keeps other offers fixed per currency and ignores rewards", () => {
  const draft = group({ split: true });

  draft.quote.lines[0].precision = 0.5;
  draft.quote.lines.push(gold);
  draft.quote.rewards = [gold];

  const record = createSharedQuote(draft);

  record.shares[0].amounts = [68.5, 0, 3];
  record.shares[1].amounts = [5, 1, 0];
  record.shares[2].amounts = [20, 3, 0];
  record.shares[3].amounts = [20, 3, 0];
  record.shares[4].amounts = [10, 0, 0];

  const tip = partyTip(record);
  const impact = (id) => offerTipImpact(record, id, tip).map((line) => line.amount);

  assert.deepEqual(
    tip.tips.map((line) => line.amount),
    [23.5, 2],
  );
  assert.deepEqual(impact("Jo"), [15, 1]);
  assert.deepEqual(impact("Alice"), [23.5, 0]);
  assert.deepEqual(impact("other"), [0, 0]);
  assert.equal(record.tip, undefined);
});

test("excess never funds another currency, auto-balance, or an excess reward", () => {
  const draft = group({ split: true });

  draft.quote.lines.push(gold);
  draft.quote.rewards = [gold];

  const record = createSharedQuote(draft);
  const proposed = act(record, "Jo", "adjust", {
    actorId: "Elin",
    changes: [
      { index: 0, amount: 30 },
      { index: 1, amount: 0 },
    ],
  });

  assert.equal(sharedStage(proposed), "contributions");
  assert.equal(sharedStage({ ...proposed, autoBalance: true }), "excess");
  proposed.shares[0].amounts[2] = 2;
  assert.equal(sharedStage(proposed), "excess");
});
