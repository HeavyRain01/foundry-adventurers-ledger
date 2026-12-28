import { PAYMENT_ERROR } from "../../transactions/settlement/payment-errors-core.js";
import { planPayment, paymentAvailability } from "../../transactions/settlement/payment-core.js";
import { planFulfillment, validRewardQuote } from "../../transactions/settlement/reward-core.js";
import { paymentMix } from "../conversion/exchange-core.js";
import { coinBreakdown, grantCoin } from "../conversion/exchange-terms-core.js";
import { tenderKey, isWalletCurrency } from "../tenders/tender-core.js";

export function paymentIntent(mix, only) {
  if (!mix || mix.status) return;

  const summary = (lines) => lines.map((line) => [tenderKey(line), line.amount]);

  return { only: only || "", amounts: JSON.stringify([summary(mix.paid), summary(mix.back)]) };
}

export function allocatedPrice(snapshot, share) {
  return snapshot.lines.flatMap((line, index) =>
    share.amounts[index] ? [{ ...line, amount: share.amounts[index] }] : [],
  );
}

export function canPay(state, lines, exchange, intent) {
  const mix = paymentMix(exchange, lines, state, intent?.only);

  if (mix?.status || (intent && paymentIntent(mix)?.amounts !== intent.amounts)) return false;

  return !planPayment(state, paidLines(lines, mix)).status;
}

function paidLines(lines, mix) {
  return mix ? [...lines.filter((line) => !mix.terms.includes(line)), ...mix.paid] : lines;
}

function credits(exchange, rewards, mix) {
  const change = mix?.back.map((line) => grantCoin(line, exchange)) ?? [];
  const converted = rewards.flatMap((line) =>
    line.quoted
      ? coinBreakdown(exchange, line, line.amount).map((coin) => grantCoin(coin, exchange))
      : [line],
  );

  return [...change, ...converted];
}

// Attach the net quoted allocation only once, after all corresponding coins moved.
// Physical change never contributes to reward statistics.
function account(steps, terms, indices) {
  if (!steps.length || !terms.length || !indices) return;

  const step = steps.at(-1);

  step.allocations ??= [];
  for (const term of terms)
    step.allocations.push({ index: indices.get(term), amount: term.amount });
}

function tracker(indices) {
  if (!indices) return;

  return (step, line, amount) => {
    step.allocations ??= [];
    if (indices.has(line)) step.allocations.push({ index: indices.get(line), amount });
  };
}

// Include non-convertible currencies in the breakdown without changing their payment rules.
export function walletSummary(state, lines, mix) {
  if (!state) return;

  const terms = lines.filter(isWalletCurrency);

  if (!terms.length) return;

  const fixed = terms.filter((line) => !mix?.terms.includes(line));
  const balances = paymentAvailability(state, fixed);
  const held = fixed.map((line, index) => ({ ...line, amount: balances[index] ?? 0 }));
  const short = fixed.some((line, index) => line.amount > held[index].amount);

  return {
    before: [...(mix?.before ?? []), ...held],
    paid: [...(mix?.paid ?? []), ...fixed],
    back: mix?.back ?? [],
    terms,
    status: short ? PAYMENT_ERROR.INSUFFICIENT : mix?.status,
  };
}

export function planWallet(state, lines, rewards, options) {
  const { exchange, intent, indices, makeId, chargesFirst } = options;
  const mix = paymentMix(exchange, lines, state, intent?.only);

  if (mix?.status) return { status: mix.status };
  if (intent && paymentIntent(mix)?.amounts !== intent.amounts)
    return { status: PAYMENT_ERROR.INVALID_CONTRIBUTION };

  const track = tracker(indices);
  const charge = planPayment(state, paidLines(lines, mix), track);

  if (charge.status) return charge;

  const grants = credits(exchange, rewards, mix);

  if (exchange && !validRewardQuote(grants)) return { status: PAYMENT_ERROR.INVALID_REWARD };

  const plan = planFulfillment(state, charge, grants, makeId, chargesFirst || !!mix, track);

  if (plan.status) return plan;

  const debits = plan.steps.slice(0, charge.steps.length);

  if (mix) account(mix.back.length ? plan.steps : debits, mix.terms, indices);
  account(
    plan.steps,
    rewards.filter((line) => line.quoted),
    indices,
  );

  const receipt = (mix || options.currencyPolicy) && walletSummary(state, lines, mix);

  return { ...plan, rewards: grants, ...(receipt && { receipt }) };
}
