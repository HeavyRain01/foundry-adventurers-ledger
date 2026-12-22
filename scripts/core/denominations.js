// Precision 2 belongs to older invoices. New fractional definitions store their coin step.
export function amountScale(precision) {
  if (!precision) return 1;
  if (precision === 2) return 100;
  const scale = 1 / precision;
  return Number.isInteger(scale) && scale > 1 && scale <= 100 && 100 % scale === 0 ? scale : NaN;
}

export function coinStep(precision) {
  return 1 / amountScale(precision);
}

export function denominations(rows) {
  if (!Array.isArray(rows) || rows.length > 99) return null;
  const values = new Set();
  const names = new Set();
  const pieces = [];
  for (const row of rows) {
    const name = typeof row?.name === "string" && row.name.trim();
    const text = String(row?.value ?? "").trim();
    if (!name || name.length > 80 || names.has(name.toLowerCase())) return null;
    if (!/^0?\.\d{1,2}$/.test(text)) return null;
    const pieceValue = Number(text);
    if (!pieceValue || values.has(pieceValue)) return null;
    names.add(name.toLowerCase());
    values.add(pieceValue);
    pieces.push({ name, value: pieceValue });
  }
  pieces.sort((left, right) => right.value - left.value);
  const minimum = pieces.at(-1)?.value;
  const step = Math.round((minimum ?? 1) * 100);
  if (100 % step || pieces.some((row) => Math.round(row.value * 100) % step)) return null;
  return pieces;
}

export function spendable(amount, precision) {
  if (amount == null) return null;
  const scale = amountScale(precision);
  if (Number.isInteger(amount)) return amount;
  return Math.floor(Math.round(amount * 100) / (100 / scale)) / scale;
}
