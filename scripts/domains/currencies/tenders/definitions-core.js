import { currencyPathParts } from "./currency-paths-core.js";
import { denominations } from "../../../core/denominations.js";
import { normalizeTender } from "./tender-core.js";

export function allowsPieces(kind, path, system) {
  return (
    kind === "actor" &&
    !!currencyPathParts(path) &&
    system.currency({ kind, path }).fractional !== false
  );
}

export function normalizeCurrency(definition, system) {
  const tender = normalizeTender(definition);

  if (!tender) return null;
  if (typeof definition.visible === "boolean") tender.visible = definition.visible;
  if (allowsPieces(tender.kind, tender.path, system)) {
    if (definition.denominations) {
      const pieces = denominations(definition.denominations);

      if (!pieces) return null;
      tender.denominations = pieces;
      tender.precision = pieces.at(-1)?.value ?? 0;
    } else {
      const legacy = system.currency(tender).legacyPrecision;

      if (legacy) tender.precision = definition.precision === 0 ? 0 : legacy;
    }
  }

  const icon = typeof definition.icon === "string" && definition.icon.trim();

  return icon ? { ...tender, icon } : tender;
}

export function currencyId({ precision, visible, icon, denominations, ...identity }) {
  return JSON.stringify(identity);
}

export function currencyFields(definition = {}) {
  return {
    kind: definition.match?.type ?? "actor",
    label: definition.label ?? "",
    storage: definition.match?.value ?? definition.path ?? "",
    quantityPath: definition.kind === "item" ? (definition.path ?? "") : "",
    fractional: !!definition.precision,
    visible: definition.visible,
    pieces:
      definition.denominations ??
      (definition.precision === 2 ? [{ name: "1/100", value: 0.01 }] : []),
    icon: definition.icon ?? "",
  };
}

/** Compare only editable fields, including implicit hundredths in legacy definitions. */
export function definitionBaseline(rows) {
  return JSON.stringify(rows.map(currencyFields));
}
