import { combineAmounts } from "../core/amount.js";
import { MAX_REWARD_LINES } from "../core/loot.js";
import { storedBalance } from "./invoice-core.js";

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

export function validRewardQuote(lines) {
  const minimum = lines.reduce(
    (total, line) => total + (line.kind === "loot" ? (line.pulls ?? 1) : 1),
    0,
  );
  if (minimum > MAX_REWARD_LINES) return false;
  const copies = lines.reduce((total, line) => total + rewardCopyCount(line), 0);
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
  return true;
}

export function planFulfillment(state, charge, rewards, makeId, chargesFirst) {
  const charges = charge.steps.map((step) => ({ ...step }));
  const steps = chargesFirst ? [] : charges;
  const chargedBalances = new Map(
    chargesFirst
      ? charges.filter((step) => step.kind === "actor").map((step) => [step.path, step.after])
      : [],
  );
  for (const [rewardIndex, line] of rewards.entries()) {
    if (line.kind === "actor" && !creditActor(steps, state, line, chargedBalances))
      return { status: "invalidReward" };
    for (let copy = 0; copy < rewardCopyCount(line); copy++) {
      steps.push({
        kind: "create",
        documentId: makeId(),
        documentType: line.documentType,
        rewardIndex,
        label: line.label,
        path: line.path,
        before: 0,
        after: line.path && !line.individual ? line.amount : 1,
      });
    }
  }
  return { steps: chargesFirst ? [...charges, ...steps] : steps };
}
