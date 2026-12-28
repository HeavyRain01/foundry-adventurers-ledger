import { SPLIT_UNIT } from "./conversion-options-core.js";

const MAX_REMAINDERS = 512;

export const SEARCH_LIMIT = 30_000;

// Weights are already reduced to coprime integers. A unit of account can be
// smaller than every real coin. Record the cheapest way to reach each remainder
// modulo the cheapest piece. Adding another cheapest piece is always possible.
function minimums(weights) {
  const step = weights.at(-1);

  // Bound both the search and saved quote size for extreme custom rates.
  if (!step || step > MAX_REMAINDERS || !weights.every(Number.isSafeInteger)) return;

  const costs = Array(step).fill(Infinity);

  costs[0] = 0;

  const visited = new Set();

  while (visited.size < step) {
    const next = costs.reduce(
      (best, cost, index) =>
        !visited.has(index) && cost < (costs[best] ?? Infinity) ? index : best,
      -1,
    );

    if (next < 0) return;
    visited.add(next);
    for (const weight of weights) {
      const amount = costs[next] + weight;
      const residue = amount % step;

      if (Number.isSafeInteger(amount) && amount < costs[residue]) costs[residue] = amount;
    }
  }

  return costs;
}

export function splitExchange(exchange) {
  const weights = exchange.coins.map((coin) => Number(coin.weight));
  const pieces = weights.at(-1) > 1 && minimums(weights);

  return pieces
    ? { ...exchange, splitUnit: SPLIT_UNIT.EXACT, pieceMinimums: pieces }
    : { ...exchange, splitUnit: SPLIT_UNIT.SMALLEST };
}

export function supportedAmount({ pieceMinimums }, amount) {
  if (!pieceMinimums) return true;

  return Number.isSafeInteger(amount) && amount >= pieceMinimums[amount % pieceMinimums.length];
}

export function supportedShare(line, amount, total = line.amount) {
  return supportedAmount(line, amount) && supportedAmount(line, total - amount);
}

function upperBound(costs, total, cap, low) {
  if (low > total || low > cap) return -1;

  return Math.min(cap, total - costs[(total - low) % costs.length]);
}

// Counts one full step apart leave the same remainder class. Jump directly
// to the largest count in each class that still leaves a payable amount.
export function pieceCount(costs, total, weight) {
  const step = costs.length;
  const limit = Math.floor(total / weight);
  let best = 0;

  for (let count = limit; count > Math.max(best, limit - step); count--) {
    const rest = total - count * weight;
    const missing = costs[rest % step] - rest;

    if (missing <= 0) return count;

    const groups = Math.ceil(missing / (step * weight));

    best = Math.max(best, count - groups * step);
  }

  return best;
}

// Count only values that can be paid out on both sides of the split.
export function sliderPosition({ pieceMinimums, amount: total }, amount) {
  if (!pieceMinimums) return amount;

  let position = -1;

  for (const low of pieceMinimums) {
    const high = upperBound(pieceMinimums, total, amount, low);

    if (high >= low) position += 1 + Math.floor((high - low) / pieceMinimums.length);
  }

  return position;
}

export function sliderAmount(line, position) {
  if (!line.pieceMinimums) return position;

  let low = 0;
  let high = line.amount;

  while (low < high) {
    const middle = low + Math.floor((high - low) / 2);

    if (sliderPosition(line, middle) < position) low = middle + 1;
    else high = middle;
  }

  return low;
}

// Choose the nearest spendable share that also leaves a spendable remainder.
function nearest(costs, total, cap, target) {
  const step = costs.length;
  let best = 0;

  for (const low of costs) {
    const high = upperBound(costs, total, cap, low);

    if (high < low) continue;

    const rank = Math.max(0, Math.round((target - low) / step));
    const amount = low + step * Math.min(rank, Math.floor((high - low) / step));
    const delta = Math.abs(amount - target) - Math.abs(best - target);

    if (delta < 0 || (delta === 0 && amount > best)) best = amount;
  }

  return best;
}

// With custom rates, choosing the closest split for one Actor can leave a
// remainder the other wallets cannot cover. Retry by residue within a fixed
// search budget, preserving the original proposals if no solution fits.
function fitWallets(costs, rows, left, budget, rank = 0) {
  if (rank === rows.length) return left === 0;

  const row = rows[rank];
  const required = Math.max(0, left - row.rest);

  for (const low of costs) {
    if (--budget.left < 0) return false;

    const high = upperBound(costs, left, row.cap, low);

    if (high < low || high < required) continue;

    const last = high - ((high - low) % costs.length);

    for (let amount = last; amount >= Math.max(low, required); amount -= costs.length) {
      if (--budget.left < 0) return false;
      if (fitWallets(costs, rows, left - amount, budget, rank + 1)) {
        row.amount = amount;

        return true;
      }
    }
  }

  return false;
}

function retrySplit(costs, rows, total) {
  let available = 0;

  for (const row of rows.slice().reverse()) {
    row.rest = available;
    available = Math.min(total, available + row.cap);
  }
  if (available >= total) fitWallets(costs, rows, total, { left: SEARCH_LIMIT });
}

export function pieceShares(line, total, caps) {
  const rows = caps.map((cap, index) => ({ index, cap: Number(cap) }));

  rows.sort((first, second) => first.cap - second.cap);

  let left = Number(total);

  for (const [rank, row] of rows.entries()) {
    const target = left / (rows.length - rank);
    const amount = nearest(line.pieceMinimums, left, row.cap, target);

    row.amount = amount;
    left -= amount;
  }
  if (left) retrySplit(line.pieceMinimums, rows, Number(total));

  // Earlier Actors get indivisible remainders when balances are equal.
  const ordered = [...rows].sort(
    (first, second) => first.cap - second.cap || second.amount - first.amount,
  );
  const shares = [];

  for (const [rank, row] of rows.entries()) shares[row.index] = ordered[rank].amount;

  return shares;
}
