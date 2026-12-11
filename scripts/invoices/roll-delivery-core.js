import { validRewardQuote } from "./reward-core.js";
import { combineAmounts, validAmount } from "../core/amount.js";
import { itemChargeTender, selectedCurrency, tenderKey } from "./tender-core.js";

export function freezeRollTerms(catalog, tenders, sources) {
  const plan = catalog?.rollPlan;
  if (!plan) return catalog;
  const charges = plan.charges.map(({ name, tenderId, item }) => ({
    name,
    tender: item ? itemChargeTender(item) : selectedCurrency(tenders, tenderId),
  }));
  if (charges.some((charge) => !charge.tender)) return null;
  const rewards = (plan.rewards ?? []).map(({ name }, index) => {
    const { amount, ...reward } = sources[index];
    return { name, reward };
  });
  return { ...catalog, rollPlan: { ...plan, charges, rewards } };
}

function chargedLines(snapshot, totals) {
  const lines = structuredClone(snapshot.lines);
  for (const { name, tender } of snapshot.catalog.rollPlan.charges) {
    if (!validAmount(totals[name], tender.precision)) return null;
    const line = lines.find(
      (row) =>
        tenderKey(row) === tenderKey(tender) &&
        row.unit === tender.unit &&
        (row.precision ?? 0) === (tender.precision ?? 0),
    );
    const amount = combineAmounts(line?.amount ?? 0, totals[name], tender.precision);
    if (amount === null) return null;
    if (line) line.amount = amount;
    else lines.push({ ...tender, amount });
  }
  return lines;
}

function rewardedLines(snapshot, totals) {
  const pending = snapshot.catalog.rollPlan.rewards;
  if (!pending?.length) return snapshot.rewards ?? [];
  const rewards = [...(snapshot.rewards ?? [])];
  for (const { name, reward } of pending) {
    const amount = totals[name];
    if (!validAmount(amount, reward.precision)) return null;
    rewards.push({ ...reward, amount });
  }
  return validRewardQuote(rewards) ? rewards : null;
}

export function resolvedRollInvoice(snapshot, rolls, corrections = {}) {
  const { rollPlan, ...catalog } = snapshot.catalog;
  const totals = {};
  for (const { name } of rollPlan.formulas) {
    const rolledAmount = Object.hasOwn(corrections, name) ? corrections[name] : rolls[name];
    if (!Number.isFinite(rolledAmount)) return null;
    Object.defineProperty(totals, name, { value: rolledAmount, enumerable: true });
  }
  const lines = chargedLines(snapshot, totals);
  const rewards = rewardedLines(snapshot, totals);
  if (!lines || !rewards) return null;
  const description = snapshot.description.replace(
    /\{\{([a-zA-Z][a-zA-Z0-9_]*)\}\}/g,
    (token, name) => (Object.hasOwn(totals, name) ? String(totals[name]) : token),
  );
  return {
    ...snapshot,
    description,
    lines,
    ...(rewards.length && { rewards }),
    catalog: {
      ...catalog,
      inputs: { ...catalog.inputs, ...totals },
      rolls,
      corrections,
      formulas: rollPlan.formulas,
    },
  };
}
