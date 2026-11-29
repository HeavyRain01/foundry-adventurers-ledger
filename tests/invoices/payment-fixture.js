import { createInvoiceService } from "../../scripts/invoices/invoice-service.js";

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

export function paymentFixture(options = {}) {
  const { balance = 10, owner = true, fails = false } = options;
  const { validStorage = true, rewards, beforeOutcome } = options;
  const { actor, balances } = actorFixture(balance, fails);
  const invoice = legacyInvoice(rewards);
  const repository = {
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
  return {
    service: createInvoiceService(repository),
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
