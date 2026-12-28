import { pieceShares } from "../../../currencies/conversion/coin-pieces-core.js";
import { amountScale } from "../../../../core/denominations.js";
import { amountUnits } from "../../../../core/amount.js";

// Fill capped shares first. Assign indivisible remainders in original Actor order.
function wholeShares(rows, left) {
  let free = rows;

  while (left && free.length) {
    const count = BigInt(free.length);
    const each = left / count;
    const capped = free.filter((row) => row.whole <= each);

    if (!capped.length) {
      for (const [rank, row] of free.entries())
        row.amount = each + (BigInt(rank) < left % count ? 1n : 0n);

      return;
    }
    for (const row of capped) {
      row.amount = row.whole;
      left -= row.whole;
    }
    free = free.filter((row) => row.whole > each);
  }
}

// Spend fractional units only for a fractional total or exhausted whole-unit capacity.
export function balancedAmounts(line, total, caps) {
  if (line.pieceMinimums) return pieceShares(line, total, caps);

  const scale = BigInt(amountScale(line.precision));

  if (line.precision && line.precision !== 2) {
    const pieces = caps.map((whole) => ({ whole, amount: 0n }));

    wholeShares(pieces, total);

    return pieces.map((row) => Number(row.amount) / Number(scale));
  }

  const rows = caps.map((cap) => ({ cap, whole: cap / scale, amount: 0n }));

  wholeShares(rows, total / scale);

  let left = total;

  for (const row of rows) {
    row.amount *= scale;
    left -= row.amount;
  }
  if (left > 0n) fillRemainder(rows, left);

  return rows.map(({ amount }) => {
    const quantity = Number(amount) / Number(scale);

    return amountUnits(quantity, line.precision) === Number(amount) ? quantity : null;
  });
}

function fillRemainder(rows, left) {
  const free = rows.filter((row) => row.amount < row.cap);

  free.sort((first, second) => {
    const fits =
      Number(second.cap - second.amount >= left) - Number(first.cap - first.amount >= left);

    return fits || Number(first.amount - second.amount) || Number(second.cap - first.cap);
  });
  for (const row of free) {
    const room = row.cap - row.amount;
    const extra = room < left ? room : left;

    row.amount += extra;
    left -= extra;
    if (!left) break;
  }
}
