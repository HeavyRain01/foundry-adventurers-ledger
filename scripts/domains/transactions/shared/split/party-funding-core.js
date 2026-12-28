import { amountUnits } from "../../../../core/amount.js";
import { balancedAmounts } from "../terms/party-balance-core.js";
import { exchangeAvailability } from "../../../currencies/conversion/exchange-core.js";
import { spendable } from "../../../../core/denominations.js";
import { isCoin } from "../../../currencies/tenders/tender-core.js";

// Keep this map local to the GM. Never publish another Actor's wallet with a quote.
export function priceLimits(record, paymentState) {
  if (!paymentState || !record.snapshot.lines.length) return;

  return new Map(
    record.shares.map(({ actorId }) => [
      actorId,
      exchangeAvailability(paymentState(actorId), record.snapshot.lines, record.snapshot.exchange),
    ]),
  );
}

function capacity(row, index, line, limits) {
  const available = limits?.get(row.actorId);

  if (!available || index >= available.length) return line.amount;

  return Math.max(0, Math.min(spendable(available[index] ?? 0, line.precision), line.amount));
}

export function distribute(shares, owner, index, line, limits) {
  let left = BigInt(amountUnits(line.amount, line.precision));
  const free = [];

  for (const row of shares) {
    if (row.recipientId === owner || row.fixed?.includes(index)) {
      left -= BigInt(amountUnits(row.amounts[index], line.precision));
    } else {
      const amount = capacity(row, index, line, limits);

      free.push({ row, cap: BigInt(amountUnits(amount, line.precision) ?? 0) });
    }
  }
  if (left < 0n) left = 0n;

  const amounts = balancedAmounts(
    line,
    left,
    free.map(({ cap }) => cap),
  );

  if (amounts.includes(null)) return false;
  for (const [rank, { row }] of free.entries()) row.amounts[index] = amounts[rank];

  return true;
}

export function fundPrices(record, paymentState) {
  if (!record || record.version !== 2 || !paymentState) return record;

  const limits = priceLimits(record, paymentState);

  for (const [index, line] of record.snapshot.lines.entries()) {
    if (isCoin(line) && !distribute(record.shares, null, index, line, limits)) return null;
  }
  for (const share of record.shares)
    share.state = share.amounts.some(Boolean) ? "offered" : "passed";

  return record;
}
