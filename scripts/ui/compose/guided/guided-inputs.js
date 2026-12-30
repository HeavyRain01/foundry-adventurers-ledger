import { editedTerms } from "../../../domains/transactions/quotes/quote-edits-core.js";
import { invoiceTerms } from "../composer.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";
import { inputDestinations } from "./guided-inputs-core.js";
import { showFormulas } from "./guided-formulas.js";
import { inputOptions } from "../../blocks/suggestions/input-suggestion-options.js";
import { copiedRollsFor } from "../quotes/quote-refresh.js";
import { rollAverage } from "../../../core/roll-estimate.js";
import { averageLabel } from "../quotes/roll-preview.js";
import { renderDialogContent } from "../../templates/dom.js";

function markDestinations(card, name, uses) {
  const labels = card.querySelector("[data-input-destinations]");

  for (const badge of labels.children) {
    badge.hidden = !uses[badge.dataset.use].has(name);
  }
  labels.hidden = !labels.querySelector("[data-use]:not([hidden])");
}

function readValue(card, input, rolls) {
  if (input.type === "inlineRoll") {
    const formula =
      rolls?.formulas?.find((roll) => roll.name === input.name)?.formula ?? input.formula;
    const field = card.querySelector("[data-roll-formula]");

    if (field && field.textContent !== formula) field.textContent = formula;

    const average = rollAverage(formula);
    const label = averageLabel(formula);

    card.querySelector("[data-average]").textContent = label;

    const display = [formula, label, translate("Adjust.Delivery")].filter(Boolean).join(" · ");

    return { value: display, formula, average };
  }
  if (input.type === "rollTable")
    return { value: card.querySelector("[data-table-result]").textContent };
  if (input.type === "item") {
    const field = card.querySelector("[data-item-value]");

    return {
      value: field.dataset.itemName,
      icon: card.querySelector("[data-item-link] img").getAttribute("src"),
    };
  }

  return { value: card.querySelector("input, select").value.trim() };
}

function inputValues(form, step) {
  // ProseMirror shares its name with the saved textarea while an edit is open.
  const saved = form.querySelector("[data-quote-description] textarea[name=description]");
  const uses = inputDestinations(editedTerms(invoiceTerms(form)), saved.value);
  const target = step === "presentation" ? "description" : step;
  const inputs = inputOptions(form.querySelector(".invoices-transaction-terms"), "");
  const cards = new Map(
    Array.from(
      form.querySelectorAll("[data-service-inputs]:enabled [data-input-destinations]"),
      (slot) => [slot.dataset.inputDestinations, slot.closest(".invoices-guided-input")],
    ),
  );
  const values = [];

  for (const input of inputs) {
    const { name, type } = input;
    const card = cards.get(name);

    if (!card) continue;
    markDestinations(card, name, uses);

    const current = readValue(card, input, copiedRollsFor(form));

    values.push({
      name,
      type,
      ...current,
      active: uses[target]?.has(name),
      description: uses.description.has(name),
    });
  }

  return values;
}

export async function showInputSummary(state) {
  const { host, form, draft, route } = state;
  const root = host.querySelector("[data-input-summary]");
  const inputs = route.includes("inputs") ? inputValues(form, draft.step) : [];
  const values = inputs.filter((input) => input.value);

  host.querySelector(".invoices-compose-prompt [data-estimate-note]").hidden =
    draft.step !== "inputs" || !inputs.some(({ average }) => Number.isFinite(average));

  const formulas = showFormulas(state, inputs);
  const visible = !["quote", "recipients", "inputs"].includes(draft.step) && values.length > 0;
  const key = visible ? JSON.stringify(values) : null;

  if (key === state.inputSummaryKey) return formulas;
  state.inputSummaryKey = key;
  root.hidden = true;
  if (!visible) return formulas;

  const [body] = await Promise.all([renderDialogContent("input-summary", { values }), formulas]);

  if (state.inputSummaryKey !== key) return;
  root.replaceChildren(...body.children);
  root.hidden = false;
}
