import { amountField } from "../../currencies/currency-suggestions.js";

function sources(form) {
  return new Map(
    Array.from(
      form.querySelectorAll(
        '[data-service-inputs]:not(:disabled) input[type=number][name^="input."]',
      ),
      (input) => [input.name.slice(6), input.value],
    ),
  );
}

function link(input, values) {
  const text = input.value.trim();

  if (!text.startsWith("@") || !values.has(text.slice(1))) return;
  input.dataset.quoteParameter = text.slice(1);
  input.value = values.get(input.dataset.quoteParameter);
}

export function initializeQuoteAmounts(form, root) {
  const values = sources(form);

  for (const input of root.querySelectorAll(amountField)) link(input, values);
}

export function bindQuoteAmounts(form, root) {
  root.addEventListener(
    "input",
    ({ target }) => {
      if (target.matches(amountField)) delete target.dataset.quoteParameter;
    },
    true,
  );
  root.addEventListener("change", ({ target }) => {
    if (target.matches(amountField)) link(target, sources(form));
  });

  const sync = ({ target }) => {
    if (!target.matches("[data-service-inputs]:not(:disabled) input[type=number]")) return;
    for (const field of root.querySelectorAll("[data-quote-parameter]"))
      if (field.dataset.quoteParameter === target.name.slice(6)) field.value = target.value;
  };

  form.addEventListener("input", sync);
  form.addEventListener("change", sync);
}
