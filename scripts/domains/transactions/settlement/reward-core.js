import { PAYMENT_ERROR } from "./payment-errors-core.js";
import { combineAmounts } from "../../../core/amount.js";
import { MAX_REWARD_LINES } from "../../../core/loot.js";
import { itemStep } from "./payment-core.js";
import { storedBalance } from "../../currencies/wallets/balances-core.js";

export { MAX_REWARD_LINES };

const MAX_CREATED_DOCUMENTS = 48;
const MAX_REWARD_DATA = 128_000;

export function rewardLines(snapshot) {
  return snapshot.rewards ?? [];
}

function rewardCopyCount(line) {
  if (line.kind === "actor") return 0;

  return line.path && !line.individual ? 1 : line.amount;
}

// Keep the first snapshot index for creation and recovery without rewriting the issued rolls.
function grantLines(lines) {
  const grants = new Map(lines.entries());
  const firstBySource = new Map();

  for (const [index, line] of grants) {
    if (!stackableItem(line) || !line.sourceId) continue;

    const key = JSON.stringify([line.sourceId, line.path]);
    const first = firstBySource.get(key);

    if (first === undefined) {
      firstBySource.set(key, index);
      continue;
    }

    const stack = grants.get(first);
    const amount = combineAmounts(stack.amount, line.amount);

    if (amount === null) return null;
    grants.set(first, { ...stack, amount });
    grants.delete(index);
  }

  return grants;
}

export function validRewardQuote(lines) {
  const minimum = lines.reduce(
    (total, line) => total + (line.kind === "loot" ? (line.pulls ?? 1) : 1),
    0,
  );

  if (minimum > MAX_REWARD_LINES) return false;

  const grants = grantLines(lines);

  if (!grants) return false;

  const copies = [...grants.values()].reduce((total, line) => total + rewardCopyCount(line), 0);

  return copies <= MAX_CREATED_DOCUMENTS && JSON.stringify(lines).length <= MAX_REWARD_DATA;
}

function creditActor(steps, state, line, chargedBalances) {
  const precision = state.balancePrecision?.(line.path) || line.precision;
  const before =
    chargedBalances.get(line.path) ?? storedBalance(state.actorSource, line.path, precision);

  if (before === null) return false;

  let step = steps.find((candidate) => candidate.kind === "actor" && candidate.path === line.path);

  if (!step) {
    step = {
      kind: "actor",
      path: line.path,
      label: line.label,
      ...(precision && { precision }),
      before,
      after: before,
    };
    steps.push(step);
  }

  const after = combineAmounts(step.after, line.amount, precision);

  if (after === null) return false;
  step.after = after;
  step.includesReward = true;

  return step;
}

function stackableItem(line) {
  return line.kind === "item" && line.documentType === "Item" && line.path && !line.individual;
}

function creditStack(steps, inventory, charges, line) {
  if (!stackableItem(line) || !line.data?.type) return false;

  const sources = [line.sourceId, line.data.flags?.core?.sourceId];

  for (const item of inventory ?? []) {
    if (
      !item.sourceId ||
      !sources.includes(item.sourceId) ||
      item.source.type !== line.data.type ||
      item.quantityPath !== line.path
    )
      continue;

    const charge = charges.find((step) => step.itemId === item.id);

    if (charge && (!charge.after || charge.path !== line.path)) continue;

    const existing = steps.find((step) => step.itemId === item.id);
    const stack = existing ?? itemStep(item, line.path);

    if (!stack) continue;
    if (!existing && charge) stack.before = stack.after = charge.after;

    const after = combineAmounts(stack.after, line.amount);

    if (after === null) continue;
    if (!existing) steps.push(stack);
    stack.after = after;
    stack.itemType = item.source.type;
    stack.includesReward = true;

    return stack;
  }

  return false;
}

export function planFulfillment(state, charge, rewards, makeId, chargesFirst, track) {
  const charges = charge.steps.map((step) => ({ ...step }));
  const steps = chargesFirst ? [] : charges;
  const chargedBalances = new Map(
    chargesFirst
      ? charges.filter((step) => step.kind === "actor").map((step) => [step.path, step.after])
      : [],
  );
  const grants = grantLines(rewards);

  if (!grants) return { status: PAYMENT_ERROR.INVALID_REWARD };
  for (const [rewardIndex, line] of grants) {
    const step =
      line.kind === "actor"
        ? creditActor(steps, state, line, chargedBalances)
        : creditStack(steps, state.inventory, charges, line);

    if (step) track?.(step, rewards[rewardIndex], line.amount);
    else if (line.kind === "actor") return { status: PAYMENT_ERROR.INVALID_REWARD };
    else createRewards(steps, line, rewardIndex, makeId, track, rewards);
  }

  return { steps: chargesFirst ? [...charges, ...steps] : steps };
}

function createRewards(steps, line, rewardIndex, makeId, track, rewards) {
  for (let copy = 0; copy < rewardCopyCount(line); copy++) {
    const step = {
      kind: "create",
      documentId: makeId(),
      documentType: line.documentType,
      rewardIndex,
      label: line.label,
      path: line.path,
      before: 0,
      after: line.path && !line.individual ? line.amount : 1,
    };

    track?.(step, rewards[rewardIndex], step.after);
    steps.push(step);
  }
}
