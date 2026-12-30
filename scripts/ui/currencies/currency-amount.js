import { bindCurrencySuggestions } from "./currency-suggestions.js";
import { validAmount } from "../../core/amount.js";
import { CURRENCY_ICON_FALLBACK } from "../../domains/currencies/tenders/currency-icons-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { bindExpressions, expressionIssue } from "../blocks/suggestions/amount-expression.js";

export function currencyAmountFields(tenders, lines = []) {
  const fields = tenders.map((tender) => ({ ...tender, value: "" }));

  for (const line of lines) {
    const tenderId = line.tender ?? line.tenderId;

    if (!tenderId) continue;

    let field = fields.find((entry) => entry.id === tenderId && entry.value === "");

    if (!field) {
      const tender = tenders.find((entry) => entry.id === tenderId);

      field = tender
        ? { ...tender }
        : {
            id: tenderId,
            currencyName: translate("CatalogMissingTender", { tender: tenderId }),
            icon: CURRENCY_ICON_FALLBACK,
          };
      fields.push(field);
    }
    field.secret = line.secret === true;
    field.value = line.parameter ? "@" + line.parameter : (line.expression ?? line.amount);
  }

  return fields;
}

export function termAmountValue(input) {
  return input.dataset.quoteParameter ? "@" + input.dataset.quoteParameter : input.value.trim();
}

export function filledCurrencyInputs(section) {
  return Array.from(section?.querySelectorAll("[data-currency-amount]") ?? []).filter(
    (input) => termAmountValue(input) || input.validity.badInput,
  );
}

function validateTermAmount(input) {
  const amount = termAmountValue(input);
  const fractional = Number(input.dataset.precision) || 0;
  const expression = expressionIssue(input, amount);

  if (expression !== null) {
    input.setAttribute("aria-invalid", String(Boolean(expression)));
    input.setCustomValidity(expression);

    return;
  }

  const parameter = input.type === "text" && amount.startsWith("@");
  const invalid = amount && !parameter && !validAmount(amount, fractional);

  input.setAttribute("aria-invalid", String(Boolean(invalid)));
  input.setCustomValidity(
    invalid
      ? translate(fractional ? "FractionalError" : "WholeAmountError", {
          label: input.dataset.currencyLabel ?? input.getAttribute("aria-label"),
        })
      : "",
  );
}

export function bindCurrencyCapacity(section, rows, limit, updateButtons) {
  const inputs = Array.from(section.querySelectorAll("[data-currency-amount]"));

  bindCurrencySuggestions(section, inputs);
  bindExpressions(section);

  function update() {
    const fields = [...inputs, ...rows.querySelectorAll("[data-item-quantity][type=text]")];

    for (const input of fields) validateTermAmount(input);

    const feedback = section.querySelector("[data-precision-feedback]");

    if (feedback)
      feedback.textContent =
        fields.find((input) => input.validity.customError)?.validationMessage ?? "";

    const full = filledCurrencyInputs(section).length + rows.children.length >= limit;

    for (const input of inputs)
      input.disabled = full && !termAmountValue(input) && !input.validity.badInput;
    for (const trigger of section.querySelectorAll("[data-expression-trigger]"))
      trigger.disabled = trigger.parentElement.querySelector("input").disabled;
    updateButtons(full);
  }

  section.addEventListener("input", update);

  const definitions = section
    .closest(".invoices-service-form")
    ?.querySelector("[data-catalog-parameters]");

  definitions?.addEventListener("input", update);
  definitions?.addEventListener("change", update);
  rows.addEventListener("change", update);
  update();
}

export function bindCurrencyRow(row) {
  const select = row.querySelector("select");
  const input = row.querySelector("input");
  const sync = () => {
    input.dataset.precision = select.selectedOptions[0]?.dataset.precision ?? "0";
    input.dataset.currencyLabel = select.selectedOptions[0]?.textContent ?? "";
    validateTermAmount(input);
  };

  select.addEventListener("change", sync);
  input.addEventListener("input", sync);
  sync();
}
