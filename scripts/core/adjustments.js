import { amountScale } from "./denominations.js";
import { amountUnits } from "./amount.js";

export const termSides = ["price", "rewards"];

export function validAdjustment(percent) {
  return Number.isSafeInteger(percent) && percent >= -100;
}

// Settle each layer in the destination's smallest unit, without floating point ties.
export function adjustedAmount(amount, precision, steps = []) {
  const units = amountUnits(amount, precision);
  if (!units || !steps.every(validAdjustment)) return null;
  let scaled = BigInt(units);
  for (const percent of steps) scaled = (scaled * (100n + BigInt(percent)) + 50n) / 100n;
  const quantity = Number(scaled) / amountScale(precision);
  return amountUnits(quantity, precision) === Number(scaled) ? quantity : null;
}

export function adjustmentShade(percent) {
  if (percent > 100) return "manual";
  if (percent > 50) return "high";
  if (percent > 0) return "increase";
  if (percent < -50) return "low";
  return percent < 0 ? "decrease" : "neutral";
}
