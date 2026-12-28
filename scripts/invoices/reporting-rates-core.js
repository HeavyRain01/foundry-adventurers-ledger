import { amountScale } from "../core/denominations.js";
import { TENDER_MATCH, tenderKey } from "./tender-core.js";

function gcd(first, second) {
  while (second) [first, second] = [second, first % second];

  return first;
}

function decimalParts(text) {
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;

  return [BigInt(text.replace(".", "")), 10n ** BigInt(text.split(".")[1]?.length ?? 0)];
}

export function rateParts(text) {
  const decimalText = String(text ?? "").trim();

  if (!decimalText || decimalText.length > 100) return null;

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

export function isCurrencyMovement(line) {
  return (
    line.kind === "currency" ||
    line.kind === "actor" ||
    line.unit === "currency" ||
    line.match?.type === TENDER_MATCH.PF2E_COIN
  );
}

export function movementCurrency(line, choices) {
  if (line.kind === "currency")
    return choices.find((choice) => choice.uuid && choice.uuid === line.sourceId);
  if (!isCurrencyMovement(line)) return;

  return choices.find((choice) => choice.key === tenderKey(line));
}

function conversionRatios(choices, target) {
  const ratios = new Map();
  let scale = 1n;

  for (const choice of choices) {
    const source = rateParts(choice.rate);

    if (!source) continue;

    const ratio = relativeRate(source, rateParts(target.rate));

    ratios.set(choice.key, ratio);
    scale = (scale / gcd(scale, ratio[1])) * ratio[1];
  }

  return { ratios, scale };
}

export function convertMovements(rows, choices, target, selected) {
  const unitScale = rows.some((row) => row.quantityScale > 1n) ? 100n : 1n;

  if (unitScale !== 1n)
    rows = rows.map((row) => ({
      ...row,
      quantity: row.quantity * (unitScale / (row.quantityScale ?? 1n)),
    }));
  if (!target) return { rows, scale: unitScale, selected };

  const { ratios, scale } = conversionRatios(choices, target);
  const tender = JSON.stringify([
    target.definition.match?.type === TENDER_MATCH.SOURCE ? target.uuid : target.key,
    true,
    "",
  ]);
  const converted = rows.map((row) => {
    const ratio = ratios.get(movementCurrency(row.line, choices)?.key);

    if (!ratio) return { ...row, quantity: row.quantity * scale };
    if (row.tender === selected) selected = tender;

    return {
      ...row,
      line: target.definition,
      tender,
      quantity: row.quantity * ratio[0] * (scale / ratio[1]),
    };
  });

  return { rows: converted, scale: scale * unitScale, selected, targetKey: tender };
}

export function formatQuantity(amount, scale, locale, step = 2) {
  const precision = BigInt(amountScale(step));
  const scaled = amount * precision;
  const rounded = (scaled + scale / 2n) / scale;
  const fraction = String((rounded % precision) * (100n / precision)).padStart(2, "0");
  const decimalText = String(rounded / precision) + "." + fraction;
  const display = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(decimalText);

  return scaled % scale ? "≈" + display : display;
}
