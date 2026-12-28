import { createInvoiceService } from "../../../../scripts/domains/transactions/invoices/invoice-service.js";

export const goldPrice = { amount: 5, path: "system.currency.gp" };

function actorFixture(balance, fails) {
  let currentBalance = balance;
  let deductions = 0;
  const actor = {
    id: "actor",
    toObject: () => ({ system: { currency: { gp: currentBalance } } }),
    async update(updates) {
      if (fails) return undefined;
      currentBalance = updates["system.currency.gp"];
      deductions++;

      return actor;
    },
  };

  return { actor, balances: () => ({ balance: currentBalance, deductions }) };
}

function legacyInvoice(rewards) {
  return {
    status: "pending",
    snapshot: { version: 1, actorId: "actor", recipientId: "payer", price: goldPrice, rewards },
  };
}

function paymentRepository(actor, invoice, { owner = true, validStorage = true, beforeOutcome }) {
  return {
    now: () => Date.now(),
    retryKey: () => crypto.randomUUID(),
    itemId: () => "newItem000000001",
    isAuthority: () => true,
    document: () => invoice,
    freshDocument: () => invoice,
    read: (document) => document,
    actor: () => actor,
    freshActor: () => actor,
    user: (userId) => ({ id: userId }),
    owns: () => owner,
    async outcome(document, next) {
      beforeOutcome?.(next);

      return Object.assign(document, structuredClone(next));
    },
    withActorLock: async (actorId, task) => task(),
    paymentState: (actor) => ({ actorSource: actor.toObject(), inventory: [] }),
    canApplyPayment: () => validStorage,
    applyStep: (actor, step) => actor.update({ [step.path]: step.after }),
  };
}

export function paymentFixture(options = {}) {
  const { balance = 10, fails = false, rewards } = options;
  const { actor, balances } = actorFixture(balance, fails);
  const invoice = legacyInvoice(rewards);
  const repository = paymentRepository(actor, invoice, options);

  return {
    service: createInvoiceService(repository),
    repository,
    invoice,
    actor,
    state: () => ({ status: invoice.status, ...balances() }),
  };
}

export const acceptance = {
  invoiceId: "invoice",
  authorId: "payer",
  messageId: "response",
  decision: "accept",
};
