const MAX_RATE_LENGTH = 100;

/** Nonnegative BigInt inputs. A zero accumulator adopts the first weight. */
export function gcd(first, second) {
  while (second) [first, second] = [second, first % second];

  return first;
}

export function commonScale(scale, denominator) {
  return (scale / gcd(scale, denominator)) * denominator;
}

function decimalParts(text) {
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;

  return [BigInt(text.replace(".", "")), 10n ** BigInt(text.split(".")[1]?.length ?? 0)];
}

/** Parse a positive decimal or ratio as a reduced BigInt pair, or null. */
export function rateParts(text) {
  const decimalText = String(text ?? "").trim();

  if (!decimalText || decimalText.length > MAX_RATE_LENGTH) return null;

  const [left, right = "1", ...extra] = decimalText.split("/").map((part) => part.trim());
  const sourceNumerator = decimalParts(left);
  const sourceDenominator = decimalParts(right);

  if (extra.length || !sourceNumerator?.[0] || !sourceDenominator?.[0]) return null;

  return reduced(
    sourceNumerator[0] * sourceDenominator[1],
    sourceNumerator[1] * sourceDenominator[0],
  );
}

function reduced(numerator, denominator) {
  const divisor = gcd(numerator, denominator);

  return [numerator / divisor, denominator / divisor];
}

export function relativeRate(source, target) {
  const [sourceNumerator, sourceDenominator] = source;
  const [targetNumerator, targetDenominator] = target;

  return reduced(sourceNumerator * targetDenominator, sourceDenominator * targetNumerator);
}

export function rateText([numerator, denominator]) {
  return denominator === 1n ? String(numerator) : numerator + "/" + denominator;
}
