import { combineAmounts, validAmount } from "../../../core/amount.js";
import { currencyPathParts } from "./currency-paths-core.js";

export const MAX_PRICE_LINES = 24;

const MAX_LABEL_LENGTH = 100;

// These values are part of saved selectors, including in worlds without a live provider.
export const COIN_UNITS = Object.freeze(["pp", "gp", "sp", "cp"]);

export const INVENTORY_UNITS = Object.freeze({ CREDITS: "credits", UPB: "upb" });

const SAVED_UNITS = Object.freeze([...COIN_UNITS, ...Object.values(INVENTORY_UNITS)]);

export const TENDER_MATCH = Object.freeze({
  OWNED: "owned",
  SOURCE: "source",
  COIN: "pf2eCoin",
});

export function normalizeTender(definition) {
  const label = typeof definition?.label === "string" && definition.label.trim();

  if (!label || label.length > MAX_LABEL_LENGTH) return null;

  const { kind, path, match } = definition;

  if (kind === "actor" && currencyPathParts(path)) return { kind, label, path };
  if (kind !== "item" || (path !== null && !currencyPathParts(path))) return null;

  const { type, value: selector } = match ?? {};
  const valid = {
    [TENDER_MATCH.OWNED]: typeof selector === "string" && /^[a-zA-Z0-9]{16}$/.test(selector),
    [TENDER_MATCH.SOURCE]: isItemSource(selector),
    [TENDER_MATCH.COIN]: SAVED_UNITS.includes(selector),
  };

  if (!Object.hasOwn(valid, type) || !valid[type]) return null;

  return { kind, label, path, match: { type, value: selector } };
}

/** Shared offers may split every supported line except a non-currency Item. */
export function isCoin(line) {
  return line.kind !== "item" || isWalletCurrency(line);
}

/** Charge-side currency. A source match alone may also describe an ordinary Item. */
export function isWalletCurrency(line) {
  return (
    line.kind === "actor" || line.unit === "currency" || line.match?.type === TENDER_MATCH.COIN
  );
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

export function itemChargeTender(selection) {
  const tender = normalizeTender(selection);

  return tender?.match?.type === TENDER_MATCH.SOURCE &&
    [null, "system.quantity"].includes(tender.path)
    ? tender
    : null;
}

export function selectedCurrency(tenders, tenderId) {
  const direct = tenders.get(tenderId);

  if (direct || typeof tenderId !== "string") return direct;

  // System defaults and saved definitions historically serialized fields in different orders.
  let requested;

  try {
    requested = normalizeTender(JSON.parse(tenderId));
  } catch {
    return undefined;
  }
  if (!requested) return undefined;

  const key = tenderKey(requested);

  return [...tenders.values()].find(
    (tender) => tender.label === requested.label && tenderKey(tender) === key,
  );
}

export function collectPrice(selections, tenders) {
  if (!Array.isArray(selections) || selections.length > MAX_PRICE_LINES) return null;

  const lines = new Map();

  for (const { tenderId, item, amount } of selections) {
    const tender = item ? itemChargeTender(item) : selectedCurrency(tenders, tenderId);
    const quantity = Number(amount);

    if (!tender || !validAmount(amount, tender.precision)) return null;

    const key = JSON.stringify([tenderKey(tender), tender.unit, tender.precision ?? 0]);
    const existing = lines.get(key);
    const total = combineAmounts(existing?.amount ?? 0, quantity, tender.precision);

    if (total === null) return null;
    lines.set(key, { ...(existing ?? tender), amount: total });
  }

  return [...lines.values()];
}
