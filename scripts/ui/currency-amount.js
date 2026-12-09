import { validAmount } from "../core/amount.js";
import { CURRENCY_ICON_FALLBACK } from "../invoices/currency-icons-core.js";
import { translate } from "./dialogs.js";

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
    field.value = line.parameter ? "@" + line.parameter : line.amount;
  }
  return fields;
}

export function filledCurrencyInputs(section) {
  return Array.from(section?.querySelectorAll("[data-currency-amount]") ?? []).filter(
    (input) => input.value.trim() || input.validity.badInput,
  );
}

function validateCurrencyInput(input) {
  const amount = input.value.trim();
  const fractional = input.dataset.precision === "2";
  const parameter = input.type === "text" && amount.startsWith("@");
  const invalid = amount && !parameter && !validAmount(amount, fractional ? 2 : 0);
  input.setAttribute("aria-invalid", String(Boolean(invalid)));
  input.setCustomValidity(
    invalid
      ? translate(fractional ? "FractionalError" : "WholeAmountError", {
          label: input.dataset.currencyLabel,
        })
      : "",
  );
}

export function bindCurrencyCapacity(section, rows, limit, updateButtons) {
  const inputs = Array.from(section.querySelectorAll("[data-currency-amount]"));
  function update() {
    for (const input of inputs) validateCurrencyInput(input);
    const feedback = section.querySelector("[data-precision-feedback]");
    if (feedback)
      feedback.textContent =
        inputs.find((input) => input.validity.customError)?.validationMessage ?? "";
    const full = filledCurrencyInputs(section).length + rows.children.length >= limit;
    for (const input of inputs) input.disabled = full && !input.value && !input.validity.badInput;
    updateButtons(full);
  }
  section.addEventListener("input", update);
  rows.addEventListener("change", update);
  update();
}

export function bindCurrencyRow(row) {
  const select = row.querySelector("select");
  const input = row.querySelector("input");
  const sync = () => {
    input.dataset.precision = select.selectedOptions[0]?.dataset.step === "0.01" ? "2" : "0";
    input.dataset.currencyLabel = select.selectedOptions[0]?.textContent ?? "";
    validateCurrencyInput(input);
  };
  select.addEventListener("change", sync);
  input.addEventListener("input", sync);
  sync();
}
