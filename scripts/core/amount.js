import { amountScale } from "./denominations.js";

// Calculate with integer units while keeping Foundry document values numeric.
export function amountUnits(amount, precision = 0) {
  if (typeof amount !== "number" && typeof amount !== "string") return null;
  const text = String(amount).trim();
  if (!/^(?:\d+|\d*\.\d{1,2})$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  if (!precision && Number(fraction)) return null;
  const cents = Number(whole + fraction.padEnd(2, "0"));
  const units = precision ? cents / (100 / amountScale(precision)) : Number(whole);
  if (!Number.isSafeInteger(units)) return null;
  if (precision && exactHundredths(Number(text)) !== BigInt(cents)) return null;
  return units;
}

export function validAmount(amount, precision) {
  return amountUnits(amount, precision) > 0;
}

export function combineAmounts(first, second, precision = 0, subtract = false) {
  const left = amountUnits(first, precision);
  const right = amountUnits(second, precision);
  if (left === null || right === null) return null;
  const units = subtract ? left - right : left + right;
  const amount = units / amountScale(precision);
  return amountUnits(amount, precision) === units ? amount : null;
}

export function exactHundredths(amount) {
  const [whole, fraction = ""] = String(amount).split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

export function addReportedAmount(first, second) {
  const total = exactHundredths(first) + exactHundredths(second);
  if (total % 100n === 0n) return total / 100n;
  return (
    String(total / 100n) +
    "." +
    String(total % 100n)
      .padStart(2, "0")
      .replace(/0$/, "")
  );
}
