import { PAYMENT_ERROR } from "./payment-errors-core.js";
import { TENDER_MATCH } from "../../currencies/tenders/tender-core.js";
import { spendable } from "../../../core/denominations.js";
import { combineAmounts, validAmount } from "../../../core/amount.js";
import { storedBalance, storedItemBalance } from "../../currencies/wallets/balances-core.js";

function matches(item, { type, value: selector }) {
  if (type === TENDER_MATCH.OWNED) return item.id === selector;
  if (type === TENDER_MATCH.SOURCE) return item.sourceId === selector;

  return type === TENDER_MATCH.COIN && item.coin === selector;
}

function actorResource(resources, state, line) {
  const precision = state.balancePrecision?.(line.path) || line.precision;
  const before = storedBalance(state.actorSource, line.path, precision);

  if (before === null) return null;

  const key = JSON.stringify(["actor", line.path]);

  if (!resources.has(key)) {
    resources.set(key, {
      kind: "actor",
      path: line.path,
      ...(precision && { precision }),
      label: line.label,
      before,
      after: before,
    });
  }

  return resources.get(key);
}

function itemBalance(item, path) {
  if (item.hasContents) return null;
  if (path !== null) return storedItemBalance(item.source, path);
  if (item.quantityPath && storedItemBalance(item.source, item.quantityPath) !== 1) return null;

  return 1;
}

export function itemStep(item, path) {
  const before = itemBalance(item, path);

  if (before === null) return null;

  return {
    kind: "item",
    itemId: item.id,
    sourceId: item.sourceId ?? null,
    coin: item.coin ?? null,
    ...(path && item.retainedPath === path && { keepEmpty: true }),
    path,
    label: item.name,
    before,
    after: before,
  };
}

function itemResources(resources, inventory, line) {
  const candidates = inventory.filter((item) => matches(item, line.match));

  return candidates.map((item) => {
    const existing = resources.get(item.id);

    if (existing) return existing.path === line.path ? existing : null;

    const step = itemStep(item, line.path);

    if (!step) return null;
    resources.set(item.id, step);

    return step;
  });
}

const MATCH_ORDER = Object.freeze({
  [TENDER_MATCH.OWNED]: 0,
  [TENDER_MATCH.SOURCE]: 1,
  [TENDER_MATCH.COIN]: 2,
});

function allocate(line, candidates, track) {
  let remaining = line.amount;

  for (const step of candidates) {
    const taken = Math.min(spendable(step.after, line.precision), remaining);

    step.after = combineAmounts(step.after, taken, step.precision, true);
    remaining = combineAmounts(remaining, taken, line.precision, true);
    if (step.after === null || remaining === null) return false;
    if (taken) track?.(step, line, taken);
    if (!remaining) break;
  }

  return remaining === 0;
}

function byMatchPriority(first, second) {
  return (MATCH_ORDER[first.match?.type] ?? -1) - (MATCH_ORDER[second.match?.type] ?? -1);
}

function paymentAllocation(state, lines, track) {
  const balances = new Map();
  const resources = new Map();
  const ordered = [...lines].sort(byMatchPriority);
  let status;

  for (const line of ordered) {
    if (!validAmount(line.amount, line.precision))
      return { balances, status: PAYMENT_ERROR.INVALID_CURRENCY };

    const candidates =
      line.kind === "actor"
        ? [actorResource(resources, state, line)]
        : itemResources(resources, state.inventory, line);

    if (candidates.includes(null)) {
      status = PAYMENT_ERROR.INVALID_CURRENCY;
      continue;
    }
    balances.set(
      line,
      candidates.reduce((total, step) => total + step.after, 0),
    );
    if (!allocate(line, candidates, track)) status ??= PAYMENT_ERROR.INSUFFICIENT;
  }

  return {
    balances,
    status,
    steps: [...resources.values()].filter((step) => step.before !== step.after),
  };
}

export function paymentAvailability(state, lines) {
  const balances = state && paymentAllocation(state, lines).balances;

  return lines.map((line) => balances?.get(line) ?? null);
}

export function planPayment(state, lines, track) {
  const { status, steps } = paymentAllocation(state, lines, track);

  return status ? { status } : { steps };
}

export function resourceBalance(step, { actorSource, inventory, rewardDocuments }) {
  if (step.kind === "actor") return storedBalance(actorSource, step.path, step.precision);
  if (step.kind === "create") {
    const document = rewardDocuments.get(`${step.documentType}.${step.documentId}`);

    if (!document) return 0;
    if (document.receipt !== step.documentId) return null;

    return step.path ? storedItemBalance(document.source, step.path) : 1;
  }

  const item = inventory.find((candidate) => candidate.id === step.itemId);

  if (!item) return step.includesReward || step.keepEmpty ? null : 0;
  if (step.itemType && item.source.type !== step.itemType) return null;
  if ((item.sourceId ?? null) !== step.sourceId || (item.coin ?? null) !== step.coin) return null;

  return itemBalance(item, step.path);
}
