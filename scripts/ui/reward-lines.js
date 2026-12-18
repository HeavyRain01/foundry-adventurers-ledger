import {
  bindLootPicker,
  setLoot,
  rewardSource,
  secretFlag,
  bindVisibility,
  syncPicker,
} from "./reward-visibility.js";
import { bindItemPicker, itemInputRow } from "./item-input-picker.js";
import { isRewardItem } from "../catalog/reward-terms-core.js";
import { bindCurrencyCapacity, termAmountValue, filledCurrencyInputs } from "./currency-amount.js";
import { bindTermDrop } from "./term-drop.js";
import { bindTermDocument, bindTermIcon, labelTransactionItem } from "./term-icon.js";
import { visibleRewardSource } from "../invoices/foundry-rewards.js";
import { MAX_REWARD_LINES } from "../invoices/reward-core.js";
import { observe, translate } from "./dialogs.js";

export function selectedRewards(form) {
  const currencies = filledCurrencyInputs(form.querySelector("[data-rewards]")).map((input) => ({
    tenderId: input.dataset.currencyAmount,
    amount: termAmountValue(input),
    ...secretFlag(input.closest(".invoices-currency-amount")),
  }));
  const lines = Array.from(form.querySelectorAll("[data-reward-lines] > div"), (row) => {
    const amount = termAmountValue(row.querySelector('[name="rewardAmount"]'));
    if (row.dataset.lootTableUuid)
      return { lootTableUuid: row.dataset.lootTableUuid, amount, secret: true };
    const settings = { amount, ...secretFlag(row) };
    if (row.dataset.itemInput) return { itemInput: row.dataset.itemInput, ...settings };
    const tender = row.querySelector('[name="rewardTender"]');
    return tender
      ? { tenderId: tender.value, ...settings }
      : { uuid: row.querySelector('[name="rewardUuid"]').value, ...settings };
  });
  return [...currencies, ...lines];
}

function setSelection(row, selection) {
  const quantity = row.querySelector('[name="rewardAmount"]');
  if (selection.lootTableUuid) return setLoot(row, selection);
  row.querySelector("[data-secret-reward]").checked = selection.secret === true;
  if (selection.uuid && !isRewardItem(selection.uuid)) {
    quantity.type = "number";
    quantity.min = quantity.step = "1";
    quantity.removeAttribute("aria-autocomplete");
  }
  quantity.value = selection.parameter
    ? "@" + selection.parameter
    : (selection.expression ?? selection.amount ?? 1);
  const currency = row.querySelector('[name="rewardTender"]');
  if (selection.itemInput) itemInputRow(row, selection.itemInput);
  else if (!currency) {
    row.querySelector('[name="rewardUuid"]').value = selection.uuid ?? "";
    const label = row.querySelector("[data-reward-label]");
    if (label) observe(labelReward(row, label, selection.uuid));
    bindTermDocument(row, selection.uuid);
  } else if (selection.tenderId) {
    if (!Array.from(currency.options).some((option) => option.value === selection.tenderId))
      currency.add(new Option(translate("Unavailable"), selection.tenderId));
    currency.value = selection.tenderId;
  }
  if (currency) bindCurrency(quantity, currency);
  bindTermIcon(row);
}
function bindCurrency(quantity, currency) {
  const sync = () => {
    quantity.min = quantity.step = currency.selectedOptions[0]?.dataset.step ?? "1";
  };
  currency.addEventListener("change", sync);
  sync();
}

async function labelReward(row, label, uuid) {
  label.textContent = translate("Unavailable");
  const source = await visibleRewardSource(uuid);
  if (!source) return;
  label.textContent = source.name;
  row
    .querySelector("[data-secret-reward]")
    .setAttribute("aria-label", translate("SecretNamed", { name: source.name }));
  labelTransactionItem(row, source.name);
  const icon = row.querySelector("[data-reward-icon]");
  if (source.img) {
    icon.src = source.img;
    icon.hidden = false;
  }
}

function bindRewardDrop(element, append) {
  const target = element.querySelector("[data-term-drop]");
  bindTermDrop(target, {
    effects: true,
    resolve: rewardSource,
    add: (source) =>
      source.documentName === "RollTable"
        ? append("loot", { lootTableUuid: source.uuid })?.querySelector("input").focus()
        : append("source", { uuid: source.uuid }),
  });
}

function rewardRows(element) {
  const rows = element.querySelector("[data-reward-lines]");
  const override = element.querySelector('[name="overrideRewards"]');
  rewardCapacity(element, rows);
  const changed = () => rows.dispatchEvent(new Event("change", { bubbles: true }));
  function append(type, selection = {}) {
    if (rows.children.length >= MAX_REWARD_LINES) return;
    const template = element.querySelector(`[data-reward-${type}]`);
    const row = template.content.firstElementChild.cloneNode(true);
    setSelection(row, selection);
    row.querySelector("[data-reward-remove]").addEventListener("click", () => {
      const next =
        row.nextElementSibling?.querySelector("input:not([type=hidden])") ??
        element.querySelector("[data-loot-picker]");
      row.remove();
      changed();
      syncPicker(element);
      next?.focus();
    });
    rows.append(row);
    if (override) override.checked = true;
    changed();
    return row;
  }
  override?.addEventListener("change", () => {
    if (!override.checked) rows.replaceChildren();
    changed();
  });
  return append;
}

export function bindRewards(root, initial = []) {
  const element = root.querySelector("[data-rewards]");
  if (!element) return;
  const append = rewardRows(element);
  element.querySelector("[data-reward-add-currency]")?.addEventListener("click", () => {
    append("currency");
    if (element.hasAttribute("data-service-rewards"))
      element.querySelector('[data-reward-lines] > :last-child [name="rewardTender"]')?.focus();
  });
  bindItemPicker(element, (line) => append("source", line));
  bindRewardDrop(element, append);
  bindVisibility(element);
  bindLootPicker(element, append);
  for (const selection of initial)
    if (!selection.tenderId || !element.querySelector("[data-currency-columns]"))
      append(
        selection.lootTableUuid ? "loot" : selection.tenderId ? "currency" : "source",
        selection,
      );
}

function rewardCapacity(element, rows) {
  const buttons = element.querySelectorAll(
    "[data-loot-picker],[data-item-picker],[data-reward-add-currency], [data-term-drop]",
  );
  bindCurrencyCapacity(element, rows, MAX_REWARD_LINES, (full) => {
    for (const button of buttons) {
      if (button.matches("[data-term-drop]")) button.setAttribute("aria-disabled", String(full));
      else
        button.disabled =
          full &&
          !(button.matches("[data-loot-picker]") && element.querySelector("[data-loot-invalid]"));
    }
  });
}
