import { previewItemTerms } from "./quote-item-input.js";
import { copiedRollsFor } from "./quote-refresh.js";
import { copiedSteps, previewRolls } from "./roll-preview.js";
import { chargeBalances } from "../../individual/recipient-invoice.js";
import { catalogTenders } from "../../../infrastructure/foundry/catalog/foundry-catalog.js";
import { adjustedAmount, termSides } from "../../../core/adjustments.js";
import { evaluateAmountExpression } from "../../../core/amount-expression.js";
import { adjustmentSteps } from "../../../domains/transactions/quotes/adjustment-core.js";
import { editedTerms } from "../../../domains/transactions/quotes/quote-edits-core.js";
import { invoiceTerms } from "../composer.js";
import { bindAdjustments } from "../../blocks/term-editor/term-adjustment.js";
import {
  emptyTerms,
  pendingLine,
  previewText,
  comparison,
  previewColumns,
  unchanged,
} from "./adjustment-preview.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../../templates/dom.js";

function quantity(line, row, { parameters, inputs }) {
  if (line.expression)
    return evaluateAmountExpression(line.expression, {
      parameters,
      inputs,
      precision: row.precision,
      item: !!(line.item || line.uuid),
    });
  if (!line.parameter) return { amount: line.amount };

  const input = parameters.find((parameter) => parameter.name === line.parameter);

  return input?.type === "inlineRoll"
    ? { pending: [input.name] }
    : { amount: inputs[line.parameter] };
}

function quoteLine(line, row, side, context, steps) {
  if (row.kind === "effect") return { label: row.label, result: row.amount };

  const count = side === "price" ? context.priceCount : 1;
  const { amount, pending } = quantity(line, row, context);

  if (pending && !steps.includes(-100)) return pendingLine(line, row, steps, context);
  if (pending) return { label: row.name + " → 0", result: 0 };

  const adjusted = adjustedAmount(amount, row.precision, steps);

  if (adjusted === null)
    return {
      label: translate("Adjust.Pending"),
      result: translate("Adjust.Pending"),
      invalid: true,
    };

  const label = comparison(amount, adjusted, row.name);

  return {
    label: count > 1 ? label : unchanged(label, row, context.settings?.[side]),
    result: adjusted,
  };
}

function resolveColumn(column, side, context) {
  const rows = [],
    labels = [],
    calculations = [];
  const count = side === "price" ? context.priceCount : 1;
  let invalid = false;

  for (const [index, row] of column.rows.entries()) {
    const line = column.source[index];
    const manual = adjustmentSteps(line, context.settings?.[side], count);
    const steps = manual.length ? manual : copiedSteps(line, side, context.copied);
    const item = quoteLine(line, row, side, context, steps);
    const formula = line.expression ?? (line.parameter && "@" + line.parameter);

    if (formula) calculations.push({ formula, steps, result: item.result, name: row.name });
    labels.push(item.label);
    if (item.invalid) invalid = true;
    if (item.result !== 0)
      rows.push({
        ...row,
        source: column.source[index],
        comparison: item.comparison ?? item.label,
        result: item.result,
        grant: side === "rewards" && Number.isFinite(item.result),
      });
  }

  return { rows, invalid, heading: column.heading, empty: emptyTerms(side), labels, calculations };
}

function availability(form, { rows }) {
  const recipients = form.querySelectorAll("[data-recipient-pair]:checked");

  if (recipients.length !== 1) return;

  const tenders = catalogTenders();
  const charges = rows.filter(
    (row) => Number.isFinite(row.result) && (row.source.item || tenders.has(row.source.tender)),
  );

  if (!charges.length) return;

  const progress = charges.map(({ source, result: amount }) => ({
    line: { ...(source.item ?? tenders.get(source.tender)), amount },
    remaining: amount,
  }));
  const balances = chargeBalances(recipients[0].dataset, progress);

  balances.charges.forEach(({ status, state }, index) =>
    Object.assign(charges[index], { status, state }),
  );
}

function display(root, columns) {
  const form = root.closest("form");
  const box = form.querySelector("[data-adjustment-message]");
  const empty = columns.every((col) => !col.rows.length);
  const missing = !!form.querySelector("[data-service-inputs]:enabled [required]:invalid");
  const invalid = columns.some((col) => col.invalid);
  const reduced = columns.some((col) => col.rows.length < col.labels.length);
  const key = empty ? "Empty" : missing || invalid ? "Pending" : reduced ? "Omitted" : null;

  box.hidden = !key;
  box.textContent = key ? translate("Adjust." + key) : "";
  // Missing inputs must reach composer validation so the GM can correct them.
  root.toggleAttribute("data-adjustment-blocked", empty);
  form.dispatchEvent(new CustomEvent("invoicesAdjusted", { detail: columns }));
  for (const [position, panel] of root.querySelectorAll("[data-adjustment]").entries()) {
    panel.querySelector("[data-adjustment-preview]").textContent = previewText(
      columns[position].labels,
      termSides[position],
    );
  }

  return empty;
}

function readInputs(form) {
  const entries = [];

  for (const [name, inputValue] of new FormData(form))
    if (name.startsWith("input.") && inputValue.trim())
      entries.push([name.slice(6), Number(inputValue)]);

  return Object.fromEntries(entries);
}

function cachedSources() {
  let key, labels;

  return (fields, form) => {
    const terms = previewItemTerms(form, editedTerms(fields));
    const next = JSON.stringify(terms);

    if (key !== next) {
      key = next;
      labels = previewColumns(terms);
    }

    return labels;
  };
}

function previewState(form, root) {
  let revision = 0;
  const getSources = cachedSources();
  const summary = form.querySelector("[data-adjustment-summary]");

  return async (context) => {
    const current = ++revision;

    if (!context || root.hidden) {
      summary.hidden = true;

      return;
    }

    const fields = invoiceTerms(form);
    const sources = await getSources(fields, form);

    if (current !== revision) return;

    const options = {
      ...context,
      inputs: readInputs(form),
      priceCount: fields.priceCount,
      settings: fields.adjustments,
    };
    const columns = sources.map((column, position) =>
      resolveColumn(column, termSides[position], options),
    );

    summary.hidden = display(root, columns);

    form.dispatchEvent(new Event("adjustmentValidation"));
    if (summary.hidden) return;
    availability(form, columns[0]);

    const body = await renderDialogContent("adjustment-summary", { columns });

    if (current === revision) summary.replaceChildren(...body.children);
  };
}

export function quoteAdjustments(form) {
  const root = form.querySelector("[data-adjustments]");
  const paint = previewState(form, root);
  let context;
  const refresh = () => context && observe(paint(context));

  form.querySelector("[data-recipient-picker]")?.addEventListener("change", refresh);

  let initial;
  const preset = (side) => context?.presets[side];
  const reset = bindAdjustments(root, undefined, preset);

  for (const event of ["input", "change"]) form.addEventListener(event, refresh);

  return {
    clear(saved) {
      context = null;
      root.hidden = true;
      root.removeAttribute("data-adjustment-blocked");
      form.querySelector("[data-adjustment-message]").hidden = true;
      observe(paint(null));
      initial = saved?.adjustments;
      reset();
    },
    show(parameters, presets) {
      const copied = copiedRollsFor(form);

      context = { parameters, presets, copied, rolls: previewRolls(parameters, copied) };

      const merged = (side) => [side, { ...presets[side], ...initial?.[side] }];

      reset(Object.fromEntries(termSides.map(merged)));
      root.hidden = false;
      refresh();
    },
  };
}
