import { expressionText } from "../../../domains/catalog/expression-terms-core.js";
import { termAmountValue } from "../../currencies/currency-amount.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";
import { formulaRows } from "./guided-formulas-core.js";
import { renderDialogContent } from "../../templates/dom.js";

export function markExpressions(form, step) {
  for (const button of form.querySelectorAll(
    ".invoices-transaction-terms [data-expression-trigger]",
  )) {
    const field = button.parentElement.querySelector(
      "[data-currency-amount], [data-item-quantity]",
    );
    const amount = field && step ? termAmountValue(field) : "";
    const active = expressionText(amount) || amount.startsWith("@");

    button.toggleAttribute("data-has-formula", active);
    if (active) button.setAttribute("aria-description", amount);
    else button.removeAttribute("aria-description");
    button.title = button.getAttribute("aria-label") + (active ? " · " + amount : "");
  }
}

const headings = { price: "CatalogPrice", rewards: "Rewards" };

export async function showFormulas(state, inputs) {
  const target = state.host.querySelector("[data-formula-preview]");
  const { step, columns } = state.draft;
  const rows = formulaRows(step, columns, inputs);
  const key = JSON.stringify([step, rows]);

  if (key === state.formulaKey) return;
  state.formulaKey = key;
  target.hidden = !rows.length;

  const list = target.querySelector(".invoices-formula-list");

  if (target.dataset.step !== step) {
    target.dataset.step = step;
    target.open = step === "presentation";
    target.querySelector("summary").hidden = target.open;
  }
  if (target.hidden) return list.replaceChildren();

  const body = await renderDialogContent("formula-preview", {
    rows: rows
      .filter((row) => row.side !== "description")
      .map((row) => ({ ...row, heading: translate(headings[row.side]) })),
    tokens: rows.filter((row) => row.side === "description"),
  });

  if (state.formulaKey === key) list.replaceChildren(...body.children);
}
