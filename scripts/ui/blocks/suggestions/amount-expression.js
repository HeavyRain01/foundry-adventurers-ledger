import { inspectAmountExpression, MAX_AMOUNT_EXPRESSION } from "../../../core/amount-expression.js";
import { amountInput } from "../../../domains/catalog/catalog-terms-core.js";
import { expressionText } from "../../../domains/catalog/expression-terms-core.js";
import { validAmount } from "../../../core/amount.js";
import { inputOptions } from "./input-suggestion-options.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../../templates/dom.js";

function options(input) {
  return {
    parameters: inputOptions(input, "").filter(amountInput),
    item: input.hasAttribute("data-item-quantity"),
    precision: Number(input.dataset.precision),
  };
}

function problem(expression, { error, range }, parameters = []) {
  if (!error) return "";
  if (error === "invalidReference") {
    const token = expression.slice(...range);
    const matches = parameters.filter(({ name }) => name.startsWith(token.slice(1)));

    if (matches.length === 1)
      return translate("ExpressionSuggestion", { token, suggestion: "@" + matches[0].name });

    return translate("ExpressionReference", { token });
  }

  return translate("ExpressionErrors." + error);
}

export function expressionIssue(input, amount) {
  if (input.type !== "text" || !expressionText(amount)) return null;
  if (!input.isConnected) return "";

  return problem(amount, inspectAmountExpression(amount, options(input)));
}

function position(panel, input) {
  const host = input.closest("[data-manager-panel]") ?? input.closest("form");
  const pane = host.getBoundingClientRect();
  const anchor = input.getBoundingClientRect();
  const width = Math.min(420, pane.width, innerWidth);

  panel.style.width = width + "px";

  const left = Math.min(anchor.left, pane.right - width, innerWidth - width);

  panel.style.left = Math.max(0, left) + "px";

  const height = panel.offsetHeight;
  const top = anchor.bottom + 7;

  panel.style.top = Math.max(0, top + height <= innerHeight ? top : anchor.top - height - 7) + "px";
}

function preview(panel, expression, context) {
  const inputs = new Map();
  const references = new Set(expression.match(/@[a-zA-Z][a-zA-Z0-9_]*/g));

  for (const field of panel.querySelectorAll("[data-sample]")) {
    const name = field.dataset.sample;

    field.parentElement.hidden = !references.has("@" + name) && context.parameters.length !== 1;
    if (!field.parentElement.hidden && field.value) inputs.set(name, field.valueAsNumber);
  }
  panel.querySelector("[data-samples]").hidden = !panel.querySelector("label:not([hidden])");

  const samples = Object.fromEntries(inputs);
  const example = inspectAmountExpression(expression, {
    ...context,
    inputs: samples,
    rolls: samples,
  });

  if (example.pending) return translate("ExpressionWaiting");
  if (example.error) return problem(expression, example);

  const before = example.beforeRounding ? example.beforeRounding + " → " : "";

  return before + example.amount + " " + context.unit;
}

function underline(panel, editor, inspection) {
  const mirror = panel.querySelector("[data-expression-mark]");
  const [start, end] = inspection.range ?? [0, 0];

  mirror.hidden = start === end || (start === 0 && end === editor.value.length);
  mirror.firstElementChild.textContent = editor.value.slice(0, start);
  mirror.lastElementChild.textContent = editor.value.slice(start, end);
  mirror.scrollTop = editor.scrollTop;
}

function feedback(panel, input, editor, unit) {
  const context = { ...options(input), unit };
  const expression = editor.value;
  const inspection = inspectAmountExpression(expression, context);

  underline(panel, editor, inspection);

  const literal = !expressionText(expression) && !expression.trim().startsWith("@");
  const invalid =
    problem(expression, inspection, context.parameters) ||
    (literal && !validAmount(expression, context.precision)
      ? translate(context.precision ? "FractionalError" : "WholeAmountError", { label: unit })
      : "");

  editor.setAttribute("aria-invalid", String(Boolean(invalid)));
  panel.querySelector("[data-expression-apply]").disabled = Boolean(invalid);
  panel.querySelector("[data-expression-feedback]").textContent =
    invalid || translate(context.item ? "ExpressionItem" : "ExpressionHelp");

  const total = preview(panel, expression, context);

  panel.querySelector("[data-example-total]").textContent = invalid ? "—" : total;
  position(panel, input);

  return !invalid;
}

function insert(editor, name) {
  const { selectionStart, selectionEnd } = editor;
  const prefix = editor.value.slice(0, selectionStart).match(/@[a-zA-Z0-9_]*$/)?.[0] ?? "";
  const start = selectionStart === selectionEnd ? selectionStart - prefix.length : selectionStart;

  if (editor.value.length + name.length + 1 - (selectionEnd - start) > MAX_AMOUNT_EXPRESSION)
    return;
  editor.setRangeText("@" + name, start, selectionEnd, "end");
  editor.focus();
  editor.dispatchEvent(new Event("input", { bubbles: true }));
}

function connect(panel, input, unit) {
  const editor = panel.querySelector("[data-expression-text]");

  editor.onscroll = () =>
    (panel.querySelector("[data-expression-mark]").scrollTop = editor.scrollTop);

  const refresh = () => feedback(panel, input, editor, unit);

  panel.addEventListener("input", refresh);
  panel.querySelector("[data-expression-cancel]").onclick = () => panel.close();
  for (const button of panel.querySelectorAll("[data-insert-input]"))
    button.onclick = () => insert(editor, button.dataset.insertInput);
  panel.querySelector("[data-expression-apply]").onclick = () => {
    if (!input.isConnected || input.matches(":disabled") || !refresh()) return;
    input.value = editor.value.trim().replace(/[\r\n]+/g, " ");
    panel.close();
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
  panel.addEventListener("keydown", (event) => event.stopPropagation());
  panel.onclose = () => {
    window.removeEventListener("resize", refresh);
    panel.remove();
    if (input.isConnected) input.focus();
  };
  window.addEventListener("resize", refresh);
  panel.showModal();
  refresh();
  editor.setSelectionRange(editor.value.length, editor.value.length);
}

async function open(trigger) {
  const input = trigger.parentElement.querySelector("input");

  if (!input || input.type !== "text" || input.matches(":disabled")) return;

  const { item, parameters } = options(input);
  const unit = item ? translate("ExpressionItems") : input.dataset.currencyLabel;
  const purpose = translate(input.closest("[data-rewards]") ? "Rewards" : "CatalogPrice");
  const body = await renderDialogContent("amount-expression", {
    expression: input.dataset.quoteParameter ? "@" + input.dataset.quoteParameter : input.value,
    target:
      purpose +
      " · " +
      (item
        ? translate("TermQuantity")
        : input.closest(".invoices-currency-amount").querySelector("span").textContent.trim()),
    parameters: parameters.map(({ name, type }) => ({
      name,
      label: translate(type === "number" ? "CatalogNumber" : "InlineRoll"),
    })),
  });

  if (!input.isConnected || input.matches(":disabled")) return;

  const panel = body.firstElementChild;

  document.body.append(panel);
  connect(panel, input, unit);
}

export function bindExpressions(section) {
  section.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-expression-trigger]");

    if (trigger) observe(open(trigger));
  });
}
