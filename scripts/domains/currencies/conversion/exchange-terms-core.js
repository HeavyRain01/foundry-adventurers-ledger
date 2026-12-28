import { SPLIT_UNIT } from "./conversion-options-core.js";
import { pieceCount, supportedAmount } from "./coin-pieces-core.js";
import { amountScale } from "../../../core/denominations.js";
import { amountUnits } from "../../../core/amount.js";
import { cost, equivalent, makeCoins, purse } from "./exchange-core.js";

export function grantCoin({ amount, ...coin }, exchange) {
  const source = exchange.grants?.find((grant) => grant.sourceId === coin.sourceId);

  return { ...(source ?? coin), amount };
}

// Preserve the basis chosen by quotes issued before splitUnit was recorded.
function unitFor(exchange, parts, total, { count, balances = [] }) {
  const sources = parts.map((line) => BigInt(equivalent(exchange, line).weight));

  return (
    exchange.coins.find((coin) => {
      const weight = BigInt(coin.weight);

      return (
        sources.every((source) => source % weight === 0n) &&
        total % (weight * BigInt(count)) === 0n &&
        balances.every((amount) => amount * BigInt(count) >= total || amount % weight === 0n)
      );
    }) ?? exchange.coins.at(-1)
  );
}

function accountingUnit(exchange) {
  const last = exchange.coins.at(-1);

  return exchange.splitUnit === SPLIT_UNIT.EXACT
    ? { ...last, precision: 0, weight: "1", pieceMinimums: exchange.pieceMinimums }
    : last;
}

function pooled(exchange, terms, reward, options) {
  const smallest = accountingUnit(exchange);
  const weight = BigInt(smallest.weight);
  const parts = terms.filter((line) => {
    const coin = equivalent(exchange, line);

    return coin && BigInt(coin.weight) % weight === 0n;
  });

  if (!parts.length) return terms;

  const total = parts.reduce(
    (sum, line) => sum + cost(equivalent(exchange, line), line.amount),
    0n,
  );
  const unit = options.fine ? smallest : unitFor(exchange, parts, total, options);

  if (
    parts.length === 1 &&
    equivalent(exchange, parts[0]) === unit &&
    (!options.fine || exchange.coins.length === 1)
  )
    return terms;

  const amount = Number(total / BigInt(unit.weight)) / amountScale(unit.precision);

  if (amountUnits(amount, unit.precision) === null || cost(unit, amount) !== total) return terms;

  const target = { ...unit, amount };
  const line = reward ? grantCoin(target, exchange) : target;

  if (reward && unit.pieceMinimums)
    Object.assign(line, { precision: 0, weight: "1", pieceMinimums: unit.pieceMinimums });

  const quoted = parts.map(({ data: source, ...term }) => term);

  return terms.flatMap((term) =>
    term === parts[0] ? [{ ...line, quoted }] : parts.includes(term) ? [] : [term],
  );
}

export function poolTerms(snapshot, count = 2, states = []) {
  if (!snapshot?.exchange?.coins?.length) return snapshot;

  const { exchange, lines, rewards } = snapshot;
  const fine =
    exchange.splitUnit === SPLIT_UNIT.SMALLEST || exchange.splitUnit === SPLIT_UNIT.EXACT;
  const balances = fine
    ? []
    : states.map((state) =>
        purse(exchange, state).reduce((sum, row) => sum + row.weight * row.available, 0n),
      );

  return {
    ...snapshot,
    lines: pooled(exchange, lines, false, { count, balances, fine }),
    rewards: pooled(exchange, rewards, true, { count, fine }),
  };
}

// Maximize each higher coin while keeping the rest payable. The saved
// minimums eliminate the need for backtracking through large mixed rewards.
function exactPieces(coins, line, amount) {
  if (!supportedAmount(line, amount)) return [];

  let left = amount;
  const pieces = [];

  for (const coin of coins) {
    const weight = Number(coin.weight);
    const count = pieceCount(line.pieceMinimums, left, weight);

    if (count) pieces.push({ ...coin, amount: count / amountScale(coin.precision) });
    left -= count * weight;
    if (!left) break;
  }

  return pieces;
}

export function coinBreakdown(exchange, line, amount) {
  const coin = equivalent(exchange, line);

  if (!coin || !amount) return [];
  if (line.pieceMinimums) return exactPieces(exchange.coins, line, amount);

  const compatible = line.quoted ? mixedCoins(exchange, line) : [];
  const pieces = makeCoins(compatible.length ? compatible : exchange.coins, cost(coin, amount));

  return pieces ?? [{ ...coin, amount }];
}

// Individual installments use the same accounting unit as a shared offer.
// Keep this independent of the order of the Actor's wallet and of later GM changes.
export function installmentLines(exchange, lines) {
  return exchange?.coins.length ? pooled(exchange, lines, false, { fine: true }) : lines;
}

export function asCoins(exchange, line, amount = line.amount) {
  if (!amount) return [];

  return line.quoted && exchange ? coinBreakdown(exchange, line, amount) : [{ ...line, amount }];
}

export function mixedCoins(exchange, line) {
  const basis = equivalent(exchange, line);

  if (!basis || exchange.coins.length < 2) return [];

  return exchange.coins.filter((coin) => BigInt(coin.weight) % BigInt(basis.weight) === 0n);
}

export function fromCoins(exchange, line, amounts) {
  const coins = mixedCoins(exchange, line);

  if (!coins.length || amounts.length !== coins.length) return null;

  let total = 0n;

  for (const [index, coin] of coins.entries()) {
    if (amountUnits(amounts[index], coin.precision) === null) return null;
    total += cost(coin, amounts[index]);
  }

  const base = equivalent(exchange, line);
  const amount = Number(total / BigInt(base.weight)) / amountScale(base.precision);

  if (amountUnits(amount, base.precision) === null || cost(base, amount) !== total) return null;

  return amount;
}
