import { bindItemPicker, itemInputRow } from "./item-input-picker.js";
import { catalogTenders } from "../../../infrastructure/foundry/catalog/foundry-catalog.js";
import {
  bindCurrencyCapacity,
  termAmountValue,
  bindCurrencyRow,
  filledCurrencyInputs,
} from "../../currencies/currency-amount.js";
import { bindTermDrop } from "./term-drop.js";
import { bindTermDocument, bindTermIcon, labelTransactionItem } from "./term-icon.js";
import { itemTender } from "../../../infrastructure/foundry/foundry-payment.js";
import { MAX_PRICE_LINES } from "../../../domains/currencies/tenders/tender-core.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

export function selectedCatalogPrices(form) {
  const currencies = filledCurrencyInputs(form.querySelector("[data-catalog-prices]")).map(
    (input) => ({
      tender: input.dataset.currencyAmount,
      quantity: termAmountValue(input),
      precision: Number(input.dataset.precision),
    }),
  );
  const lines = Array.from(form.querySelectorAll("[data-catalog-price-lines] > div"), (row) => {
    const quantity = termAmountValue(row.querySelector("input"));

    if (row.dataset.itemInput) return { itemInput: row.dataset.itemInput, quantity };

    const currency = row.querySelector("select");

    if (currency)
      return {
        tender: currency.value,
        quantity,
        precision: Number(currency.selectedOptions[0]?.dataset.precision) || 0,
      };

    return {
      item: JSON.parse(row.dataset.itemTender),
      img: row.querySelector("img").getAttribute("src"),
      quantity,
    };
  });

  return [...currencies, ...lines];
}

function setItem(row, { item, img }) {
  bindTermDocument(row, item.match?.value);
  labelTransactionItem(row, item.label);
  row.dataset.itemTender = JSON.stringify(item);
  row.querySelector("[data-item-label]").textContent = item.label;
  if (img) {
    const icon = row.querySelector("img");

    icon.src = img;
    icon.hidden = false;
  }
}

function appendCharge(section, rows, line, changed) {
  const { item, tender, parameter, amount = 1 } = line;
  const template = section.querySelector(
    item || line.itemInput ? "[data-catalog-item-template]" : "[data-catalog-currency-template]",
  );
  const row = template.content.firstElementChild.cloneNode(true);

  if (line.itemInput) itemInputRow(row, line.itemInput);
  else if (item) setItem(row, line);
  else if (tender) {
    const currency = row.querySelector("select");

    if (!Array.from(currency.options).some((option) => option.value === tender))
      currency.add(new Option(translate("CatalogMissingTender", { tender }), tender));
    currency.value = tender;
  }
  bindTermIcon(row);
  row.querySelector("input").value = parameter ? `@${parameter}` : (line.expression ?? amount);
  if (!item && !line.itemInput) bindCurrencyRow(row);

  const remove = row.querySelector("[data-term-remove]") ?? row.querySelector("button");

  remove.addEventListener("click", () => {
    row.remove();
    changed();
  });
  rows.append(row);
  changed();

  return row;
}

export function bindCatalogPrices(element, price = []) {
  const section = element.querySelector("[data-catalog-prices]");

  if (!section) return;

  const rows = section.querySelector("[data-catalog-price-lines]");
  const currency = section.querySelector("[data-catalog-add-currency]");
  const drop = section.querySelector("[data-term-drop]");

  bindCurrencyCapacity(section, rows, MAX_PRICE_LINES, (full) => {
    section.querySelector("[data-item-picker]").disabled = full;
    if (currency) currency.disabled = full;
    drop.setAttribute("aria-disabled", String(full));
  });

  const changed = () => {
    rows.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const append = (line) => appendCharge(section, rows, line, changed);

  bindItemPicker(section, append);
  for (const line of price)
    if (line.itemInput || line.item || !section.querySelector("[data-currency-columns]"))
      append(line);
  currency?.addEventListener("click", () => append({}).querySelector("select").focus());
  bindTermDrop(drop, { resolve: itemTender, add: (item) => append({ item, img: item.img }) });
}

export function overridePrices(values, previous = []) {
  const tenders = values.getAll("tender");
  const currencies = values.getAll("quantity").flatMap((quantity, index) => {
    const amount = quantity.trim();

    return amount
      ? [
          {
            quantity: amount,
            tender: tenders[index],
            precision: catalogTenders().get(tenders[index])?.precision,
          },
        ]
      : [];
  });
  const items = values.has("clearPrice")
    ? []
    : previous
        .filter((line) => line.item || line.itemInput)
        .map((line) => ({
          ...line,
          quantity: line.parameter
            ? "@" + line.parameter
            : (line.expression ?? String(line.amount)),
        }));

  return [...currencies, ...items];
}
