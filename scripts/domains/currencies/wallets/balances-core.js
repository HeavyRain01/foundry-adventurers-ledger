import { amountUnits } from "../../../core/amount.js";
import { currencyPathParts } from "../tenders/currency-paths-core.js";

function balanceAt(source, path) {
  const parts = currencyPathParts(path);

  if (!parts) return null;

  let balanceField = source;

  for (const part of parts) {
    if (
      balanceField === null ||
      typeof balanceField !== "object" ||
      !Object.hasOwn(balanceField, part)
    )
      return null;
    balanceField = balanceField[part];
  }

  return balanceField;
}

// Manual cash fields can use plain decimal text. Never parse formatted money,
// notes, localized separators or expressions as a spendable balance.
export function storedBalance(source, path, precision = 0) {
  const balance = balanceAt(source, path);

  if (typeof balance === "string" && !/^\d+(?:\.\d{1,2})?$/.test(balance)) return null;

  return amountUnits(balance, precision) === null ? null : Number(balance);
}

export function actorWriteAmount(source, path, amount) {
  return typeof balanceAt(source, path) === "string" ? String(amount) : amount;
}

export function storedItemBalance(source, path) {
  const quantity = source.system?.quantity;

  if (path === "system.quantity" && typeof quantity === "string" && /^\d+$/.test(quantity)) {
    const amount = Number(quantity);

    return Number.isSafeInteger(amount) ? amount : null;
  }

  return typeof balanceAt(source, path) === "number" ? storedBalance(source, path) : null;
}

export function itemWriteAmount(source, path, amount) {
  return path === "system.quantity" && typeof source.system?.quantity === "string"
    ? String(amount)
    : amount;
}
