import assert from "node:assert/strict";
import { createSnapshot } from "../../../../scripts/domains/transactions/invoices/invoice-core.js";
import { advanceSharedQuote } from "../../../../scripts/domains/transactions/shared/shared-negotiation-core.js";
import { createSharedQuote } from "../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";

const crown = { kind: "actor", path: "system.crowns", label: "Crowns", amount: 100 };
const recipients = [
  ["Mira", "Alice"],
  ["Aldren", "Jo"],
  ["Vera", "Rowan"],
  ["Tomas", "Kai"],
  ["Elin", "Jo"],
].map(([actorId, recipientId]) => ({
  actorId,
  actorName: actorId,
  recipientId,
  recipientName: recipientId,
}));

export function group(options = {}) {
  const quote = createSnapshot({
    actor: { id: "Mira", name: "Mira" },
    recipient: { id: "Alice", name: "Alice" },
    title: "Dinner",
    lines: [{ ...crown }],
    description: "Dinner at the Kingfisher",
  });

  return {
    id: "dinner",
    quote,
    recipients: structuredClone(recipients),
    approval: "everyone",
    ...options,
  };
}

export function treasure() {
  const item = {
    kind: "item",
    documentType: "Item",
    path: "system.quantity",
    data: { type: "loot" },
  };
  const draft = group({ id: "chest", weights: [4, 3, 2, 1] });

  draft.recipients.pop();
  draft.recipients[1].recipientId = "Sam";
  draft.quote.lines = [];
  draft.quote.rewards = [
    { ...crown, amount: 500 },
    { ...item, sourceId: "Item.potion", label: "Potion", amount: 8 },
    { ...item, sourceId: "Item.sword", label: "Sword", amount: 1 },
  ];

  return createSharedQuote(draft);
}

export function access(userId, overrides = {}) {
  return {
    userId,
    ownsActor: () => true,
    canConfirm: () => true,
    paymentState: () => ({ actorSource: { system: { crowns: 100 } }, inventory: [] }),
    ...overrides,
  };
}

export function request(record, type, fields = {}) {
  return { quoteId: record.id, revision: record.revision, type, ...fields };
}

export function act(record, userId, type, fields, overrides) {
  const next = advanceSharedQuote(record, request(record, type, fields), access(userId, overrides));

  assert.ok(next, userId + " " + type);
  assert.equal(next.revision, record.revision + 1);

  return next;
}

export function offer(record, actorId, amounts) {
  const { recipientId } = record.shares.find((share) => share.actorId === actorId);

  return act(record, recipientId, "offer", { actorId, amounts });
}

export function dinner(options) {
  let record = createSharedQuote(group(options));

  record = offer(record, "Mira", [50]);
  record = offer(record, "Aldren", [10]);
  record = offer(record, "Vera", [20]);
  record = act(record, "Kai", "pass", { actorId: "Tomas" });

  return offer(record, "Elin", [20]);
}

export function confirmAll(record) {
  for (const { recipientId, actorId, state } of record.shares) {
    if (state === "offered") record = act(record, recipientId, "confirm", { actorId });
  }

  return record;
}

export function approveAll(record) {
  return record.snapshot.approvers.reduce(
    (current, userId) => act(current, userId, "approve"),
    record,
  );
}
