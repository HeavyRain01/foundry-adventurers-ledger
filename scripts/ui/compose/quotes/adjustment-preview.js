import { editorCurrencies } from "../../currencies/editor-currencies.js";
import { termColumns } from "../../blocks/revision-history/catalog-term-display.js";
import {
  adjustmentSteps,
  presetFor,
} from "../../../domains/transactions/quotes/adjustment-core.js";
import { adjustedAmount, termSides } from "../../../core/adjustments.js";
import { signedPercent } from "../../blocks/term-editor/term-adjustment.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";
import { estimateLabel } from "./roll-preview.js";

export async function previewColumns(terms) {
  const columns = await termColumns(terms);
  const names = new Map(editorCurrencies().map((currency) => [currency.id, currency.currencyName]));

  for (const column of columns) {
    for (const [index, row] of column.rows.entries()) {
      const source = column.source[index];

      row.name = names.get(source.tender ?? source.tenderId) ?? row.name;
      if (row.kind === "currency" && !source.parameter)
        row.label = translate("PriceLine", { amount: row.amount, label: row.name });
    }
  }

  return columns;
}

export function unchanged(label, row, setting) {
  return row.kind === "item" && setting?.percent && !setting.items
    ? translate("Adjust.Unchanged", { label })
    : label;
}

export function pendingLine(line, row, steps, context) {
  const factor = steps.reduce((scale, inputValue) => scale * (1 + inputValue / 100), 1);
  const formula =
    line.expression ??
    context.parameters.find((parameter) => parameter.name === line.parameter)?.formula;
  const label = translate("Adjust.Formula", {
    formula,
    factor: Number(factor.toFixed(5)),
    name: row.name,
  });
  const estimate = estimateLabel(
    { expression: line.expression, name: line.parameter, steps },
    row.precision,
    context,
  );

  return {
    label,
    comparison: estimate ? translate("PriceLine", { amount: estimate, label: row.name }) : label,
    result: estimate || translate("Adjust.Delivery"),
  };
}

export function emptyTerms(side) {
  return translate(side === "price" ? "VariationNoPrice" : "VariationNoRewards");
}

export function previewText(lines, side, limit = 2) {
  if (!lines.length) return emptyTerms(side);

  const rest = lines.length - limit;
  const labels = lines.slice(0, limit);

  if (rest > 0) labels.push(translate("Adjust.More", { count: rest }));

  return labels.join(" · ");
}

export function comparison(before, after, name) {
  if (after === null) return translate("CatalogInvalidQuantity");

  return (Number(before) === after ? after : before + " → " + after) + " " + name;
}

export function placeLine(line, row, setting) {
  const steps = adjustmentSteps(line, setting);

  if (!steps.length || row.kind === "effect") return unchanged(row.label, row, setting);

  const input = line.expression || (line.parameter && "@" + line.parameter);

  if (input)
    return translate("Adjust.Formula", {
      formula: input,
      factor: (100 + setting.percent) / 100,
      name: row.name,
    });

  return comparison(row.amount, adjustedAmount(row.amount, row.precision, steps), row.name);
}

function changed(line, row, setting) {
  const steps = adjustmentSteps(line, setting);

  if (!steps.length || row.kind === "effect") return false;

  return (
    !!(line.expression || line.parameter) ||
    adjustedAmount(row.amount, row.precision, steps) !== Number(row.amount)
  );
}

export function placePreview(selection, columns, settings, detail = false) {
  return termSides.map((side, position) => {
    const setting = presetFor({ ...selection, place: { adjustments: settings } }, side);
    const fixed = setting.origin === "Fixed";
    const column = columns[position];
    const lines = [],
      differences = [];

    for (const [index, row] of column.rows.entries()) {
      const line = column.source[index];
      const label = placeLine(line, row, setting);

      lines.push(label);
      if (changed(line, row, setting)) differences.push(label);
      if (detail) row.label = label;
    }
    if (detail && settings?.[side]?.percent) {
      column.adjustment = fixed
        ? translate("Adjust.FixedPlace")
        : translate("Adjust." + setting.origin) + " · " + signedPercent(setting.percent);
    }

    return { side, lines, differences, fixed };
  });
}
