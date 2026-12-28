import { amountUnits, combineAmounts } from "../../../../core/amount.js";
import { amountScale } from "../../../../core/denominations.js";
import {
  exchangeTable,
  paymentMix,
  convertibleCurrency,
} from "../../../currencies/conversion/exchange-core.js";
import { splitExchange } from "../../../currencies/conversion/coin-pieces-core.js";
import { asCoins, poolTerms } from "../../../currencies/conversion/exchange-terms-core.js";
import { distribute, fundPrices } from "./party-funding-core.js";
import { allocatedPrice, walletSummary } from "../../../currencies/wallets/wallet-core.js";

export const MAX_PREVIEW_ACTORS = 20;

export const MIN_PREVIEW_ACTORS = 2;

// Use private numeric slots so Actor properties and Item stacks can be tested
// alike, with no document access or writes to user-provided property paths.
function simulatedCoins(choices) {
  return choices.map(({ definition, label, rate }, index) => ({
    kind: "actor",
    unit: "currency",
    path: "system.slot" + index,
    label,
    icon: definition.icon,
    precision: definition.precision ?? 0,
    rate,
    index,
  }));
}

function validAmounts(coins, amounts) {
  return (
    amounts.length === coins.length &&
    coins.every(({ index, precision }) => amountUnits(amounts[index], precision) !== null)
  );
}

function exchangeFor(config, coins, price, wallets) {
  if (!config.conversions) return;

  const active = coins.filter(({ index }) => {
    const choice = config.choices[index];
    const used = choice.visible || price[index] || wallets?.some((amounts) => amounts[index]);

    return used && convertibleCurrency(choice);
  });

  if (active.length) return splitExchange(exchangeTable(active, config.allowChange));
}

function wallet(coins, amounts) {
  const system = Object.fromEntries(coins.map(({ index }) => ["slot" + index, amounts[index]]));

  return { actorSource: { system }, inventory: [] };
}

function unallocated(snapshot, shares) {
  return snapshot.lines.flatMap((line, index) => {
    const units = (amount) => BigInt(amountUnits(amount, line.precision));
    const left = shares.reduce(
      (total, row) => total - units(row.amounts[index]),
      units(line.amount),
    );

    return asCoins(snapshot.exchange, line, Number(left) / amountScale(line.precision));
  });
}

function remaining(coins, amounts, payment) {
  const quantity = (list, index) => list.find((coin) => coin.index === index)?.amount ?? 0;

  return coins.map((coin) => {
    const { index, precision } = coin;
    const debit = combineAmounts(amounts[index], quantity(payment.paid, index), precision, true);
    const amount = combineAmounts(debit, quantity(payment.back, index), precision);

    return { ...coin, amount };
  });
}

function actorPayment(snapshot, row, coins, state, amounts) {
  const price = allocatedPrice(snapshot, row);
  const share = price.flatMap((line) => asCoins(snapshot.exchange, line));

  if (!state) return { share };

  const mix = paymentMix(snapshot.exchange, price, state);
  const payment = walletSummary(state, price, mix) ?? { paid: [], back: [] };

  if (payment.status) return { share, status: payment.status };

  return {
    share,
    paid: payment.paid,
    back: payment.back,
    after: remaining(coins, amounts, payment),
  };
}

export function validPreviewCount(count) {
  return Number.isInteger(count) && count >= MIN_PREVIEW_ACTORS && count <= MAX_PREVIEW_ACTORS;
}

export function previewSplit(config, price, count, wallets) {
  const coins = simulatedCoins(config.choices);

  if (!validPreviewCount(count) || !validAmounts(coins, price)) return;
  if (
    wallets &&
    (wallets.length !== count || wallets.some((amounts) => !validAmounts(coins, amounts)))
  )
    return;

  const lines = coins
    .filter(({ index }) => price[index])
    .map((coin) => ({ ...coin, amount: price[coin.index] }));
  const exchange = exchangeFor(config, coins, price, wallets);
  const snapshot = poolTerms({ lines, rewards: [], exchange }, count);
  const shares = Array.from({ length: count }, (unused, index) => ({
    actorId: index,
    recipientId: index,
    amounts: [],
  }));
  const states = wallets?.map((amounts) => wallet(coins, amounts));

  if (states) {
    if (!fundPrices({ version: 2, snapshot, shares }, (index) => states[index])) return;
  } else if (!snapshot.lines.every((line, index) => distribute(shares, null, index, line))) return;

  return {
    unpaid: unallocated(snapshot, shares),
    actors: shares.map((row, index) =>
      actorPayment(snapshot, row, coins, states?.[index], wallets?.[index]),
    ),
  };
}
