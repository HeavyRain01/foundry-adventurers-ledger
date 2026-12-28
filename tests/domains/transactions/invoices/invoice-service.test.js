import assert from "node:assert/strict";
import { test } from "node:test";
import { chargeProgress } from "../../../../scripts/domains/transactions/settlement/contribution-core.js";
import * as statistics from "../../../../scripts/domains/reporting/statistics/statistics-core.js";
import { createSnapshot } from "../../../../scripts/domains/transactions/invoices/invoice-core.js";
import { createInvoiceService } from "../../../../scripts/domains/transactions/invoices/invoice-service.js";
import { statusEvents } from "../../../../scripts/domains/transactions/invoices/status-history-core.js";

import { acceptance, goldPrice, paymentFixture } from "./payment-fixture.js";

test("duplicate authenticated acceptances transition to paid after a single deduction", async () => {
  const { service, state } = paymentFixture();

  await Promise.all([service.enqueue(acceptance), service.enqueue(acceptance)]);
  assert.deepEqual(state(), { status: "paid", balance: 5, deductions: 1 });
});

test("other users and removed owners cannot claim the payment", async () => {
  const { service, state } = paymentFixture({ owner: false });

  await service.enqueue({ ...acceptance, authorId: "bystander" });
  assert.deepEqual(state(), { status: "pending", balance: 10, deductions: 0 });
  await service.enqueue(acceptance);
  assert.deepEqual(state(), { status: "ineligible", balance: 10, deductions: 0 });
});

test("a canceled actor write remains available for review and is never replayed", async () => {
  const { service, state, invoice } = paymentFixture({ fails: true });

  await assert.rejects(service.enqueue(acceptance), /could not be confirmed/);
  await service.enqueue(acceptance);
  assert.deepEqual(state(), { status: "processing", balance: 10, deductions: 0 });
  assert.deepEqual(
    statusEvents(invoice).map(({ type }) => type),
    ["paymentReview"],
  );
});

test("legacy history begins with the first verified view and records it once", async () => {
  const { service, invoice } = paymentFixture();

  assert.deepEqual(statusEvents(invoice), []);

  const view = { ...acceptance, decision: "view", messageId: "receipt" };

  await service.enqueue({ ...view, authorId: "bystander" });
  assert.deepEqual(statusEvents(invoice), []);
  await Promise.all([service.enqueue(view), service.enqueue({ ...view, messageId: "other-tab" })]);
  await service.enqueue(acceptance);
  assert.deepEqual(
    statusEvents(invoice).map(({ type }) => type),
    ["viewed", "fulfilled"],
  );
  assert.equal(invoice.snapshot.version, 1);
});

test("insufficient exact currency preserves the actor balance", async () => {
  const { service, state } = paymentFixture({ balance: 4 });

  await service.enqueue(acceptance);
  assert.deepEqual(state(), { status: "insufficient", balance: 4, deductions: 0 });
});

test("a reward credit cannot fund a charge against the same Actor field", async () => {
  const rewards = [{ ...goldPrice, amount: 6, kind: "actor" }];
  const { service, state } = paymentFixture({ balance: 4, rewards });

  await service.enqueue(acceptance);
  assert.deepEqual(state(), { status: "insufficient", balance: 4, deductions: 0 });
});

test("invalid reward storage prevents all charges before any write", async () => {
  const rewards = [{ ...goldPrice, path: "system.missing", kind: "actor" }];
  const { service, state } = paymentFixture({ rewards });

  await service.enqueue(acceptance);
  assert.deepEqual(state(), { status: "invalidReward", balance: 10, deductions: 0 });
});

test("an unsupported write is rejected before reserving or deducting the payment", async () => {
  const { service, state, invoice } = paymentFixture({ validStorage: false });

  await service.enqueue(acceptance);
  assert.deepEqual(state(), { status: "invalidCurrency", balance: 10, deductions: 0 });
  assert.equal(invoice.payment, null);
});

test("a replenished balance requires a fresh acceptance of the retry", async () => {
  const { service, state, invoice, actor } = paymentFixture({ balance: 4 });

  await service.enqueue(acceptance);
  await actor.update({ "system.currency.gp": 8 });
  await service.enqueue({ ...acceptance, messageId: "old-duplicate" });
  assert.equal(state().balance, 8);
  await service.enqueue({ ...acceptance, messageId: "fresh", retryKey: invoice.retryKey });
  assert.equal(state().status, "paid");
  assert.equal(state().balance, 3);
});

test("a previously issued version-five transaction still settles in one payment", async () => {
  const { service, invoice, state } = paymentFixture();
  const line = { ...goldPrice, kind: "actor", label: "Gold" };

  invoice.snapshot = {
    ...invoice.snapshot,
    version: 5,
    lines: [line],
    rewards: [{ ...line, amount: 3 }],
  };
  await service.enqueue({ ...acceptance, amounts: [2] });
  assert.deepEqual(state(), { status: "invalidContribution", balance: 10, deductions: 0 });
  await service.enqueue({ ...acceptance, messageId: "legacy-full", retryKey: invoice.retryKey });
  assert.deepEqual(state(), { status: "paid", balance: 8, deductions: 1 });
  assert.equal(invoice.contributions, undefined);
});

function installmentFixture(options) {
  const fixture = paymentFixture(options);

  fixture.invoice.snapshot = createSnapshot({
    actor: fixture.actor,
    recipient: { id: "payer" },
    lines: [{ ...goldPrice, kind: "actor", label: "Gold" }],
    rewards: [{ ...goldPrice, kind: "actor", label: "Gold", amount: 3 }],
  });

  return {
    ...fixture,
    respond: (messageId, amounts, decision = "accept", comment) =>
      fixture.service.enqueue({
        ...acceptance,
        messageId,
        retryKey: fixture.invoice.retryKey,
        amounts,
        decision,
        comment,
      }),
  };
}

test("installments preserve confirmed amounts through invalid and unaffordable responses", async () => {
  const { respond, invoice, state } = installmentFixture({ balance: 3 });

  for (const [index, selection] of [[0], [6], [-1], [1.5], ["2"], null, [], [1, 0]].entries()) {
    await respond(`invalid-${index}`, selection);
    assert.equal(invoice.status, "invalidContribution");
  }
  assert.deepEqual(state(), { status: "invalidContribution", balance: 3, deductions: 0 });
  await respond("first", [2]);
  await respond("unaffordable", [3]);
  assert.deepEqual(state(), { status: "insufficient", balance: 1, deductions: 1 });
  assert.deepEqual(
    chargeProgress(invoice).map(({ paid, remaining }) => [paid, remaining]),
    [[2, 3]],
  );
  await respond("blank", undefined, "deny", "   ");
  assert.equal(invoice.status, "insufficient");
  await respond("decline", undefined, "deny", " Returning tomorrow. ");
  assert.equal(invoice.history.events.at(-1).comment, "Returning tomorrow.");
  assert.equal(invoice.history.events.at(-1).userId, "payer");
  assert.equal(invoice.status, "denied");

  const { total, rewards } = confirmedTotals(invoice);

  assert.equal(total, 2n);
  assert.deepEqual(rewards, []);
});

function confirmedTotals(invoice) {
  const payments = statistics.confirmedPayments([invoice], () => 1);
  const total = payments.reduce((sum, row) => sum + row.quantity, 0n);

  return { total, rewards: statistics.confirmedRewards([invoice], () => 1) };
}

test("a replay commits a fully checkpointed contribution without repeating its Actor write", async () => {
  const interrupt = new Set(["partial", "paid"]);
  const { respond, service, invoice, state } = installmentFixture({
    beforeOutcome(next) {
      if (interrupt.delete(next.status)) throw Error("Interrupted progress commit");
    },
  });
  const first = { ...acceptance, amounts: [2] };

  await assert.rejects(service.enqueue(first), /Interrupted progress commit/);
  assert.deepEqual(state(), { status: "processing", balance: 8, deductions: 1 });
  await Promise.all([service.enqueue(first), service.enqueue(first)]);
  assert.deepEqual(state(), { status: "partial", balance: 8, deductions: 1 });

  const final = { ...acceptance, messageId: "final", retryKey: invoice.retryKey, amounts: [3] };

  await assert.rejects(service.enqueue(final), /Interrupted progress commit/);
  assert.deepEqual(state(), { status: "processing", balance: 8, deductions: 3 });
  await Promise.all([service.enqueue(final), service.enqueue(final)]);
  await respond("late", [1]);
  assert.deepEqual(state(), { status: "paid", balance: 8, deductions: 3 });
  assert.deepEqual(
    invoice.contributions.map(({ amounts }) => amounts),
    [[2], [3]],
  );

  const { total, rewards } = confirmedTotals(invoice);

  assert.equal(total, 5n);
  assert.equal(rewards[0].quantity, 3n);
  assert.deepEqual(
    statusEvents(invoice).map(({ type }) => type),
    ["paymentRecovered", "partiallyFulfilled", "paymentRecovered", "fulfilled"],
  );
});

test("issuing and retargeting an item quote do not read Actor payment data", async () => {
  const saved = [];
  const service = createInvoiceService({
    isGM: () => true,
    actor: (actorId) => ({ id: actorId, name: actorId }),
    user: (userId) => ({ id: userId, name: userId }),
    owns: () => true,
    tenders: () => new Map(),
    save: (snapshot) => saved.push(snapshot),
  });
  const item = {
    kind: "item",
    label: "Voucher",
    match: { type: "source", value: "Item.voucher" },
    path: "system.quantity",
  };
  const details = {
    actorId: "first",
    recipientId: "payer",
    description: "Trade vouchers",
    selections: [{ item, amount: "2" }],
  };

  assert.equal(await service.issue(details), null);

  const { snapshot } = service.retarget(saved[0], "second", "other");

  assert.equal(snapshot.actorId, "second");
  assert.equal(snapshot.recipientId, "other");
  assert.deepEqual(snapshot.lines, [{ ...item, amount: 2 }]);
});
