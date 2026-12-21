import { amountUnits } from "../core/amount.js";
import { paymentAvailability } from "./payment-core.js";
import { isCoin } from "./shared-quote-core.js";

export function splitAmount(units, line) {
  const amount = Number(units) / (line.precision ? 100 : 1);
  return amountUnits(amount, line.precision) === Number(units) ? amount : null;
}

// Keep this map local to the GM. Never publish another Actor's wallet with a quote.
export function priceLimits(record, paymentState) {
  if (!paymentState || !record.snapshot.lines.length) return;
  return new Map(
    record.shares.map(({ actorId }) => [
      actorId,
      paymentAvailability(paymentState(actorId), record.snapshot.lines),
    ]),
  );
}

function capacity(row, index, line, limits) {
  const available = limits?.get(row.actorId);
  if (!available || index >= available.length) return line.amount;
  return Math.max(0, Math.min(available[index] ?? 0, line.amount));
}

export function distribute(shares, owner, index, line, limits) {
  let left = BigInt(amountUnits(line.amount, line.precision));
  let free = [];
  for (const row of shares) {
    if (row.recipientId === owner || row.fixed?.includes(index)) {
      left -= BigInt(amountUnits(row.amounts[index], line.precision));
    } else {
      const amount = capacity(row, index, line, limits);
      free.push({ row, cap: BigInt(amountUnits(amount, line.precision) ?? 0) });
    }
  }
  if (left < 0n) left = 0n;
  // Remove capped wallets before assigning indivisible remainders in recipient order.
  while (free.length) {
    const size = BigInt(free.length);
    const low = free.filter(({ cap }) => cap <= left / size);
    if (!low.length) return fill(free, left, line, index);
    for (const { row, cap } of low) {
      row.amounts[index] = splitAmount(cap, line);
      if (row.amounts[index] === null) return false;
      left -= cap;
    }
    free = free.filter((entry) => !low.includes(entry));
  }
  return true;
}

function fill(free, left, line, index) {
  const size = BigInt(free.length);
  for (const [rank, { row }] of free.entries()) {
    const units = left / size + (BigInt(rank) < left % size ? 1n : 0n);
    row.amounts[index] = splitAmount(units, line);
    if (row.amounts[index] === null) return false;
  }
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
