import { labelTransactionItem } from "../../blocks/term-editor/term-icon.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

function syncSource(row, source) {
  const button = row.querySelector("[data-term-document]");

  if (!button) return;

  const previous = button.dataset.historyLink;
  const uuid = source?.dataset.historyLink;

  if (previous === uuid) return;
  button.disabled = !uuid;
  button.toggleAttribute("data-item-link", !!uuid);
  if (!uuid) {
    delete button.dataset.historyLink;
    labelTransactionItem(row, translate("ItemInputLabel", { name: row.dataset.itemInput }));

    return;
  }
  button.dataset.historyLink = uuid;

  const icon = source.querySelector("img");
  const image = button.querySelector("img");

  image.src = icon.hidden ? "icons/svg/item-bag.svg" : icon.src;
  image.hidden = false;
  labelTransactionItem(row, source.querySelector("span").textContent);
}

export function syncItemInputs(form, guided) {
  const slots = form.querySelectorAll("[data-service-inputs]:enabled [data-item-slot]");
  const links = new Map();

  for (const slot of slots) {
    const link = slot.querySelector("[data-item-link]");

    if (guided && !link.hidden)
      links.set(slot.querySelector("[data-item-value]").name.slice(6), link);
  }
  for (const row of form.querySelectorAll(".invoices-transaction-terms [data-item-input]")) {
    syncSource(row, links.get(row.dataset.itemInput));
  }
}
