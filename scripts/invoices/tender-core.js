import { currencyPathParts } from "./invoice-core.js";

export const MAX_PRICE_LINES = 24;
export const PF2E_COIN_UNITS = ["gp", "pp", "sp", "cp"];

export function normalizeTender(definition) {
  const label = typeof definition?.label === "string" && definition.label.trim();
  if (!label || label.length > 100) return null;
  const { kind, path, match } = definition;
  if (kind === "actor" && currencyPathParts(path)) return { kind, label, path };
  if (kind !== "item" || (path !== null && !currencyPathParts(path))) return null;
  const { type, value: selector } = match ?? {};
  const valid = {
    owned: typeof selector === "string" && /^[a-zA-Z0-9]{16}$/.test(selector),
    source: isItemSource(selector),
    pf2eCoin: PF2E_COIN_UNITS.includes(selector),
  };
  if (!Object.hasOwn(valid, type) || !valid[type]) return null;
  return { kind, label, path, match: { type, value: selector } };
}

export function priceLines(snapshot) {
  return snapshot.version === 1 ? [{ ...snapshot.price, kind: "actor" }] : snapshot.lines;
}

export function tenderKey({ kind, path, match }) {
  return JSON.stringify([kind, path, match?.type, match?.value]);
}

export function isItemSource(sourceId) {
  return (
    typeof sourceId === "string" &&
    /^(?:Item\.[\w-]+|Compendium\.[\w-]+\.[\w-]+\.Item\.[\w-]+)$/.test(sourceId)
  );
}

function droppedTender(selection) {
  const tender = normalizeTender(selection);
  return tender?.match?.type === "source" && [null, "system.quantity"].includes(tender.path)
    ? tender
    : null;
}

export function collectPrice(selections, tenders) {
  if (!Array.isArray(selections) || selections.length > MAX_PRICE_LINES) return null;
  const lines = new Map();
  for (const { tenderId, item, amount } of selections) {
    const tender = item ? droppedTender(item) : tenders.get(tenderId);
    const quantity = Number(amount);
    if (!tender || !Number.isSafeInteger(quantity) || quantity < 1) return null;
    const key = JSON.stringify([tenderKey(tender), tender.unit]);
    const existing = lines.get(key);
    const total = (existing?.amount ?? 0) + quantity;
    if (!Number.isSafeInteger(total)) return null;
    lines.set(key, { ...(existing ?? tender), amount: total });
  }
  return [...lines.values()];
}
