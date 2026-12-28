import { PAYMENT_ERROR } from "../../transactions/settlement/payment-errors-core.js";
import { SPLIT_UNIT } from "./conversion-options-core.js";
import { amountUnits } from "../../../core/amount.js";
import { amountScale, coinStep, spendable } from "../../../core/denominations.js";
import { paymentAvailability } from "../../transactions/settlement/payment-core.js";
import { commonScale, gcd, rateParts } from "./rates-core.js";
import { isCoin, tenderKey } from "../tenders/tender-core.js";
import { SEARCH_LIMIT } from "./coin-pieces-core.js";

export function convertibleCurrency(choice) {
  return (
    !choice.excluded &&
    !!rateParts(choice.rate) &&
    (choice.definition.kind === "actor" || !!(choice.uuid && choice.definition.path))
  );
}

// The integer weight of one spendable piece is fixed at issue, independent of display rates.
export function exchangeTable(coins, change) {
  let common = 1n;
  const entries = coins.map((coin) => {
    const [numerator, denominatorPart] = rateParts(coin.rate);
    const denominator = denominatorPart * BigInt(amountScale(coin.precision));

    common = commonScale(common, denominator);

    return { coin, n: numerator, denominator };
  });
  const weights = entries.map(
    ({ n: numerator, denominator }) => numerator * (common / denominator),
  );
  const divisor = weights.reduce(gcd, 0n);
  const rows = coins.map((coin, index) => ({ ...coin, weight: String(weights[index] / divisor) }));

  rows.sort((left, right) => Number(BigInt(right.weight) - BigInt(left.weight)));

  return { version: 1, change, coins: rows };
}

export function equivalent(exchange, line) {
  if (!exchange) return;
  if (exchange.splitUnit === SPLIT_UNIT.EXACT && line.pieceMinimums) return line;
  if (!isCoin(line)) return;

  return exchange?.coins.find((coin) =>
    line.kind === "currency"
      ? coin.sourceId && coin.sourceId === line.sourceId
      : tenderKey(coin) === tenderKey(line),
  );
}

export function cost(coin, amount) {
  const count = amountUnits(amount, coin.precision);

  if (count === null) throw Error("Invalid currency increment");

  return BigInt(count) * BigInt(coin.weight);
}

function mix(rows, counts) {
  return rows.flatMap(({ coin }, index) =>
    counts[index] ? [{ ...coin, amount: Number(counts[index]) / amountScale(coin.precision) }] : [],
  );
}

function exactChange(rows, left, counts, budget, index = 0) {
  if (!left) return mix(rows, counts);

  const row = rows[index];

  if (budget.left-- <= 0 || !row?.divisor || left % row.divisor) return null;

  const { weight, available } = row;
  const limit = left / weight;
  let pieces = available < limit ? available : limit;

  for (; pieces >= 0n && budget.left > 0; pieces--) {
    if (left - pieces * weight > row.rest) break;

    const answer = exactChange(
      rows,
      left - pieces * weight,
      [...counts, pieces],
      budget,
      index + 1,
    );

    if (answer) return answer;
  }

  return null;
}

function capacity(rows) {
  let rest = 0n;
  let divisor = 0n;

  for (const row of rows.slice().reverse()) {
    row.rest = rest;
    if (row.available) divisor = gcd(divisor, row.weight);
    row.divisor = divisor;
    rest += row.available * row.weight;
  }

  return rest;
}

export function makeCoins(coins, total, budget = { left: SEARCH_LIMIT }) {
  const rows = coins.map((coin) => ({
    coin,
    weight: BigInt(coin.weight),
    available: BigInt(Number.MAX_SAFE_INTEGER),
  }));

  capacity(rows);

  return exactChange(rows, total, [], budget);
}

// All remaining payments lie on the grid formed by the remaining wallet.
// Stop when even the nearest possible payment cannot improve the chosen mix.
function competitive(row, due, change, best) {
  if (!row?.divisor) return false;

  const nearest = due < 0n ? -due : (row.divisor - (due % row.divisor)) % row.divisor;

  return (change || nearest === 0n) && (!best || nearest < best.extra);
}

function tenderSearch(rows, due, options, counts = [], index = 0) {
  const { budget, change } = options;

  if (budget.left-- <= 0 || (options.best && -due >= options.best.extra)) return;
  if (due <= 0n) {
    const back = due === 0n ? [] : change && makeCoins(change, -due, budget);

    if (back) {
      options.best = { paid: mix(rows, counts), back, extra: -due };

      return;
    }
  }

  const row = rows[index];

  if (!competitive(row, due, change, options.best)) return;

  const { weight, available } = row;
  const limit = due > 0n ? (due + weight - 1n) / weight : 0n;
  const search = (pieces) =>
    tenderSearch(rows, due - pieces * weight, options, [...counts, pieces], index + 1);
  const better = () => budget.left > 0 && competitive(row, due, change, options.best);

  for (let pieces = available < limit ? available : limit; pieces >= 0n && better(); pieces--) {
    if (due - pieces * weight > row.rest) break;
    search(pieces);
  }
  // With non-divisible rates the first larger payment can lack representable change.
  for (let pieces = limit + 1n; change && pieces <= available && better(); pieces++) {
    if (options.best && pieces * weight - due >= options.best.extra) break;
    search(pieces);
  }
}

export function purse(exchange, state) {
  const balances = paymentAvailability(
    state,
    exchange.coins.map((coin) => ({ ...coin, amount: coinStep(coin.precision) })),
  );

  return exchange.coins.flatMap((coin, index) => {
    const balance = balances[index];

    if (balance == null) return [];

    const amount = spendable(balance, coin.precision);
    const available = BigInt(amountUnits(amount, coin.precision) ?? 0);

    return [{ coin, balance, available, weight: BigInt(coin.weight) }];
  });
}

export function paymentMix(exchange, lines, state, only) {
  if (!exchange || !state) return;

  const terms = lines.filter((line) => equivalent(exchange, line));

  if (!terms.length) return;

  const due = terms.reduce((sum, line) => sum + cost(equivalent(exchange, line), line.amount), 0n);
  const wallet = purse(exchange, state);
  const rows = wallet.filter((row) => !only || tenderKey(row.coin) === only);
  const total = capacity(rows);
  const change = exchange.change && wallet.map((row) => row.coin);
  const budget = { left: SEARCH_LIMIT };
  const choices = { budget, change };

  if (total >= due) tenderSearch(rows, due, choices);

  const status =
    total < due
      ? PAYMENT_ERROR.INSUFFICIENT
      : !choices.best || budget.left <= 0
        ? PAYMENT_ERROR.INVALID_CURRENCY
        : undefined;
  const before = wallet.map(({ coin, balance }) => ({ ...coin, amount: balance }));

  return { before, status, terms, paid: choices.best?.paid ?? [], back: choices.best?.back ?? [] };
}

export function exchangeAvailability(state, lines, exchange) {
  const balances = paymentAvailability(state, lines);

  if (!state || !exchange) return balances;

  const total = capacity(purse(exchange, state));

  return lines.map((line, index) => {
    const coin = equivalent(exchange, line);

    if (!coin) return balances[index];

    const count = total / BigInt(coin.weight);

    return (
      Number(count > BigInt(Number.MAX_SAFE_INTEGER) ? BigInt(Number.MAX_SAFE_INTEGER) : count) /
      amountScale(coin.precision)
    );
  });
}
