import { inputOptions } from "../suggestions/input-suggestion-options.js";
import { labelTransactionItem } from "./term-icon.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

export function itemInputRow(row, name) {
  row.dataset.itemInput = name;

  const label = translate("ItemInputLabel", { name });

  row.querySelector("[data-reward-label],[data-item-label]").textContent = label;
  labelTransactionItem(row, label);

  const button = row.querySelector("[data-term-document]");

  if (button) button.disabled = true;
}

export function bindItemPicker(section, append) {
  const picker = section.querySelector("[data-item-picker]");
  const parameters = section
    .closest(".invoices-service-form")
    ?.querySelector("[data-catalog-parameters]");

  function refresh() {
    const items = inputOptions(picker, "").filter((input) => input.type === "item");

    picker.replaceChildren(picker.options[0], ...items.map(({ name }) => new Option(name, name)));
    picker.hidden = !items.length;
  }

  if (parameters) {
    for (const event of ["input", "change"]) parameters.addEventListener(event, refresh);
    refresh();
  }
  picker.addEventListener("refreshItems", refresh);
  picker.addEventListener("change", () => {
    if (!picker.value) return;

    const row = append({ itemInput: picker.value });

    picker.selectedIndex = 0;
    row?.querySelector("[data-item-quantity],input:not([type=hidden])")?.focus();
  });
}
