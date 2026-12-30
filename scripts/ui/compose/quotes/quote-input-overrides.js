import { tableName } from "../../blocks/table-reference/table-reference.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

function updateChoice(field, options) {
  const selected = field.value;
  const placeholder = field.options[0];

  field.replaceChildren(placeholder, ...options.map((label) => new Option(label, label)));
  field.value = options.includes(selected) ? selected : "";
}

export function updateQuoteInputs(form, service) {
  const fields = Object.fromEntries(
    ["serviceId", "variantId", "attachmentId"].map((key) => [key, form.elements[key]?.value]),
  );
  const parameters = service.inputsFor(fields);
  let changed = false;

  for (const input of parameters) {
    const active = "[data-service-inputs]:not(:disabled)";

    if (input.type === "choice") {
      const field = form.querySelector(
        active + ' select[name="input.' + CSS.escape(input.name) + '"]',
      );

      if (field) updateChoice(field, input.options);
    } else if (input.type === "rollTable") {
      const row = form.querySelector(
        active + ' [data-input-name="' + CSS.escape(input.name) + '"]',
      );

      if (row && row.dataset.quoteTable !== input.tableId) {
        row.dataset.quoteTable = input.tableId;
        row.querySelector("small").textContent =
          tableName(input.tableId) ?? translate("Unavailable");
        changed = true;
      }
    }
  }

  return changed;
}
