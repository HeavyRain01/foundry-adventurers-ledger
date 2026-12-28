import { SharedAction } from "./shared-options-core.js";
import { beginSplitSettlement } from "./split/party-split-core.js";
import { canPay, planWallet } from "../../currencies/wallets/wallet-core.js";
import { advanceSharedQuote } from "./shared-negotiation-core.js";

function allocatedLines(lines, amounts, offset = 0, indices = new Map()) {
  return lines.flatMap((line, index) => {
    const amount = amounts[offset + index];

    if (!amount) return [];

    const term = { ...line, amount };

    indices.set(term, offset + index);

    return [term];
  });
}

export function canFundShare(share, snapshot, state) {
  if (!state) return false;

  const lines = allocatedLines(snapshot.lines, share.amounts);

  return canPay(state, lines, snapshot.exchange);
}

export function planActorShare(share, snapshot, state, makeId, intent) {
  const indices = new Map();
  const lines = allocatedLines(snapshot.lines, share.amounts, 0, indices);
  const rewards = allocatedLines(snapshot.rewards, share.amounts, snapshot.lines.length, indices);

  if (!state) return { status: "ineligible" };

  const plan = planWallet(state, lines, rewards, {
    exchange: snapshot.exchange,
    currencyPolicy: snapshot.currencyPolicy,
    indices,
    makeId,
    chargesFirst: true,
    intent,
  });

  if (plan.status) return plan;

  return {
    actorId: share.actorId,
    recipientId: share.recipientId,
    lines,
    rewards: plan.rewards,
    ...(plan.receipt && { receipt: plan.receipt }),
    steps: plan.steps,
  };
}

// Ignore source documents for rewards that nobody will receive. Keep the issued snapshot intact.
export function settlementTerms(record) {
  const { snapshot, shares } = record;

  if (record.version !== 2) return snapshot;

  const rewards = snapshot.rewards.filter((line, index) =>
    shares.some((share) => share.amounts[snapshot.lines.length + index] > 0),
  );

  return { ...snapshot, rewards };
}

// Keep the plans on the GM side. A failed preflight must not expose a partial batch of writes.
export function planSharedSettlement(record, action, access) {
  if (action?.type !== SharedAction.FINALIZE) return null;

  const next = advanceSharedQuote(record, action, access);

  return next && settlementPlans(next, access);
}

// A live last vote and the write plan must be saved together at the same revision.
// Preview never enters the service. A failed preflight leaves the saved vote set untouched.
export function planApprovedSplit(approved, access) {
  if (!access.sourcesAvailable(settlementTerms(approved))) return null;
  if (!beginSplitSettlement(approved, access)) return null;
  delete approved.finalizedBy;
  approved.automaticSettlement = true;

  return settlementPlans(approved, access);
}

function settlementPlans(next, access) {
  const plans = [];

  for (const share of next.shares) {
    if (next.version === 2 ? !share.amounts.some(Boolean) : share.state === "passed") continue;

    const state = access.paymentState(share.actorId);
    const plan = planActorShare(
      share,
      next.snapshot,
      state,
      access.makeId,
      next.tenders?.[share.actorId],
    );

    if (plan.status) return { status: plan.status, actorId: share.actorId };
    plans.push(plan);
  }

  return { record: next, plans };
}
