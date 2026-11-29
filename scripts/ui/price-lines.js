import { droppedItemTender, itemTender } from "../invoices/foundry-payment.js";
import { MAX_PRICE_LINES } from "../invoices/tender-core.js";
import { openItemPicker } from "./item-picker.js";
import { observe, translate } from "./dialogs.js";

export function bindPriceLines(element) {
  const rows = element.querySelector("[data-price-lines]");
  const currency = element.querySelector("[data-price-template]");
  const item = element.querySelector("[data-item-template]");
  const add = element.querySelector("[data-price-add]");
  const pick = element.querySelector("[data-charge-picker]");
  const full = () => rows.children.length >= MAX_PRICE_LINES;
  const changed = () => {
    if (add) add.disabled = full();
    pick.disabled = full();
    rows.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const append = (template, tender, optional) =>
    appendPriceRow(rows, changed, template, tender, optional);
  if (currency) {
    append(currency, null, true);
    add.addEventListener("click", () => append(currency));
  }
  pick.addEventListener("click", () =>
    observe(
      openItemPicker("PickChargedItem", async (uuid) => {
        const tender = await itemTender(uuid);
        if (!tender) return "ItemSourceRequired";
        if (!full() && rows.isConnected) append(item, tender);
      }),
    ),
  );
  bindItemDrop(element.querySelector("[data-item-drop]"), full, (tender) => append(item, tender));
}

function appendPriceRow(rows, changed, template, tender, optional = false) {
  const row = template.content.firstElementChild.cloneNode(true);
  if (tender) {
    row.querySelector("[data-item-label]").textContent = tender.label;
    row.querySelector('[name="item"]').value = JSON.stringify(tender);
  }
  row.querySelector('[name="amount"]').required = !optional;
  row.querySelector("[data-price-remove]").addEventListener("click", () => {
    row.remove();
    changed();
  });
  rows.append(row);
  changed();
}

function bindItemDrop(target, full, append) {
  target.addEventListener("dragover", (event) => {
    event.preventDefault();
  });
  target.addEventListener("drop", (event) => {
    event.preventDefault();
    if (!full()) observe(addDroppedItem(event, target, full, append));
  });
}

async function addDroppedItem(event, target, full, append) {
  const tender = await droppedItemTender(event);
  if (!target.isConnected || full()) return;
  if (tender) append(tender);
  else ui.notifications.warn(translate("ItemSourceRequired"));
}

export function selectedPrices(form) {
  return Array.from(form.querySelectorAll("[data-price-lines] > div")).flatMap((row) => {
    const amount = row.querySelector('[name="amount"]').value;
    const item = row.querySelector('[name="item"]');
    if (item) return [{ item: JSON.parse(item.value), amount }];
    const field = row.querySelector('[name="amount"]');
    if (!amount && !field.required && field.validity.valid) return [];
    return [{ tenderId: row.querySelector('[name="tenderId"]').value, amount }];
  });
}
