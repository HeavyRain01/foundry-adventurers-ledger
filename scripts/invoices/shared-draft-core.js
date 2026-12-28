import { validAmount } from "../core/amount.js";
import { MAX_PRICE_LINES } from "../domains/currencies/tenders/tender-core.js";
import { validRewardQuote } from "../domains/transactions/settlement/reward-core.js";

export function partyProblems(pairs) {
  const actors = new Set(pairs.map((pair) => pair.actorId));
  const issues = [];
  if (actors.size < 2) issues.push("MoreActors");
  if (actors.size !== pairs.length) issues.push("DuplicateActor");
  return issues;
}

export function termProblems({ lines = [], rewards = [], catalog }) {
  const issues = [];
  const plan = catalog?.rollPlan;
  if (!lines.length && !rewards.length && !plan?.charges?.length && !plan?.rewards?.length)
    issues.push("MissingTransactionTerms");
  if (plan && (!plan.formulas?.length || !Array.isArray(plan.charges)))
    issues.push("InvalidQuantity");
  const pending = (plan?.rewards ?? []).map(({ reward }) => ({ ...reward, amount: 1 }));
  rewards = [...rewards, ...pending];
  if (rewards.some((line) => line.kind === "loot" || line.lootTableUuid)) issues.push("RandomLoot");
  if (rewards.some((line) => line.secret && line.kind !== "loot" && !line.lootTableUuid))
    issues.push("SecretLoot");
  if (rewards.some((line) => line.kind === "effect" || line.documentType === "ActiveEffect"))
    issues.push("Effect");
  if (lines.length > MAX_PRICE_LINES) issues.push("PriceLimit");
  if (!validRewardQuote(rewards)) issues.push("RewardLimit");
  if ([...lines, ...rewards].some((line) => !validAmount(line.amount, line.precision)))
    issues.push("InvalidQuantity");
  return issues;
}
