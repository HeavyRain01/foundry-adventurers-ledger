import { adjustedAmount } from "../core/adjustments.js";
import { validRewardQuote } from "./reward-core.js";
import { combineAmounts, validAmount } from "../core/amount.js";
import { evaluateAmountExpression } from "../core/amount-expression.js";
import { itemChargeTender, selectedCurrency, tenderKey } from "./tender-core.js";

export function freezeRollTerms(catalog, tenders, sources) {
  const plan = catalog?.rollPlan;
  if (!plan) return catalog;
  const charges = plan.charges.map(({ name, expression, tenderId, item, steps }) => ({
    ...(expression ? { expression } : { name }),
    ...(steps && { steps }),
    tender: item ? itemChargeTender(item) : selectedCurrency(tenders, tenderId),
  }));
  if (charges.some((charge) => !charge.tender)) return null;
  const rewards = (plan.rewards ?? []).map(({ name, expression, steps }, index) => {
    const { amount, ...reward } = sources[index];
    return { ...(expression ? { expression } : { name }), ...(steps && { steps }), reward };
  });
  return { ...catalog, rollPlan: { ...plan, charges, rewards } };
}

function rolledAmount({ name, expression }, target, catalog, rolls) {
  if (!expression) return rolls[name];
  const inputs = catalog.inputs ?? {};
  const parameters = [
    ...catalog.rollPlan.formulas.map(({ name }) => ({ name, type: "inlineRoll" })),
    ...Object.keys(inputs)
      .filter((key) => Number.isFinite(inputs[key]))
      .map((name) => ({ name, type: "number" })),
  ];
  return evaluateAmountExpression(expression, {
    inputs,
    parameters,
    rolls,
    precision: target.precision,
  }).amount;
}

function adjustedRoll(entry, target, catalog, totals) {
  const quantity = rolledAmount(entry, target, catalog, totals);
  return entry.steps ? adjustedAmount(quantity, target.precision, entry.steps) : quantity;
}

function chargedLines(snapshot, totals) {
  const lines = structuredClone(snapshot.lines);
  for (const charge of snapshot.catalog.rollPlan.charges) {
    const { tender } = charge;
    const quantity = adjustedRoll(charge, tender, snapshot.catalog, totals);
    if (quantity === 0 && charge.steps) continue;
    if (!validAmount(quantity, tender.precision)) return null;
    const line = lines.find(
      (row) =>
        tenderKey(row) === tenderKey(tender) &&
        row.unit === tender.unit &&
        (row.precision ?? 0) === (tender.precision ?? 0),
    );
    const amount = combineAmounts(line?.amount ?? 0, quantity, tender.precision);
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
  for (const entry of pending) {
    const { reward } = entry;
    const amount = adjustedRoll(entry, reward, snapshot.catalog, totals);
    if (amount === 0 && entry.steps) continue;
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
  if (!lines || !rewards || (!lines.length && !rewards.length)) return null;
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
