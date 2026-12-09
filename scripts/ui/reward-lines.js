import { bindCurrencyCapacity, filledCurrencyInputs } from "./currency-amount.js";
import { bindTermDrop } from "./term-drop.js";
import { bindTermDocument, bindTermIcon, labelTransactionItem } from "./term-icon.js";
import { droppedRewardUuid, visibleRewardSource } from "../invoices/foundry-rewards.js";
import { MAX_REWARD_LINES } from "../invoices/reward-core.js";
import { openItemPicker } from "./item-picker.js";
import { observe, translate } from "./dialogs.js";

export function selectedRewards(form) {
  const currencies = filledCurrencyInputs(form.querySelector("[data-rewards]")).map((input) => ({
    tenderId: input.dataset.currencyAmount,
    amount: input.value.trim(),
  }));
  const lines = Array.from(form.querySelectorAll("[data-reward-lines] > div"), (row) => {
    const amount = row.querySelector('[name="rewardAmount"]').value;
    const tender = row.querySelector('[name="rewardTender"]');
    return tender
      ? { tenderId: tender.value, amount }
      : { uuid: row.querySelector('[name="rewardUuid"]').value, amount };
  });
  return [...currencies, ...lines];
}

function setSelection(row, selection) {
  row.querySelector('[name="rewardAmount"]').value = selection.amount ?? 1;
  const currency = row.querySelector('[name="rewardTender"]');
  if (!currency) {
    row.querySelector('[name="rewardUuid"]').value = selection.uuid ?? "";
    const label = row.querySelector("[data-reward-label]");
    if (label) observe(labelReward(row, label, selection.uuid));
    bindTermDocument(row, selection.uuid);
  } else if (selection.tenderId) {
    if (!Array.from(currency.options).some((option) => option.value === selection.tenderId))
      currency.add(new Option(translate("Unavailable"), selection.tenderId));
    currency.value = selection.tenderId;
  }
  if (currency) {
    const amount = row.querySelector('[name="rewardAmount"]');
    const sync = () => {
      amount.min = amount.step = currency.selectedOptions[0]?.dataset.step ?? "1";
    };
    currency.addEventListener("change", sync);
    sync();
  }
  bindTermIcon(row);
}

async function labelReward(row, label, uuid) {
  label.textContent = translate("Unavailable");
  const source = await visibleRewardSource(uuid);
  if (!source) return;
  label.textContent = source.name;
  labelTransactionItem(row, source.name);
  const icon = row.querySelector("[data-reward-icon]");
  if (source.img) {
    icon.src = source.img;
    icon.hidden = false;
  }
}

function bindRewardDrop(element, append) {
  const target = element.querySelector("[data-term-drop]");
  if (target)
    return bindTermDrop(target, {
      effects: true,
      resolve: visibleRewardSource,
      add: (source) => append("source", { uuid: source.uuid }),
    });
  const drop = element.matches("[data-reward-drop]")
    ? element
    : element.querySelector("[data-reward-drop]");
  drop.addEventListener("dragover", (event) => event.preventDefault());
  drop.addEventListener("drop", (event) => {
    event.preventDefault();
    const uuid = droppedRewardUuid(event);
    if (!element.matches("[data-service-rewards], [data-reward-drop]")) {
      if (uuid) append("source", { uuid });
      else ui.notifications.warn(translate("RewardSourceUnavailable"));
      return;
    }
    observe(
      visibleRewardSource(uuid).then((source) => {
        if (!element.isConnected) return;
        if (source) append("source", { uuid });
        else ui.notifications.warn(translate("RewardSourceUnavailable"));
      }),
    );
  });
}

function rewardRows(element) {
  const rows = element.querySelector("[data-reward-lines]");
  const override = element.querySelector('[name="overrideRewards"]');
  const buttons = element.querySelectorAll(
    "[data-reward-add-currency], [data-reward-add-source], [data-grant-picker], [data-term-drop]",
  );
  bindCurrencyCapacity(element, rows, MAX_REWARD_LINES, (full) => {
    for (const button of buttons) button.disabled = full;
  });
  const changed = () => rows.dispatchEvent(new Event("change", { bubbles: true }));
  function append(type, selection = {}) {
    if (rows.children.length >= MAX_REWARD_LINES) return;
    const template = element.querySelector(`[data-reward-${type}]`);
    const row = template.content.firstElementChild.cloneNode(true);
    setSelection(row, selection);
    row.querySelector("[data-reward-remove]").addEventListener("click", () => {
      row.remove();
      changed();
    });
    rows.append(row);
    if (override) override.checked = true;
    changed();
  }
  override?.addEventListener("change", () => {
    if (!override.checked) rows.replaceChildren();
    changed();
  });
  return append;
}

function bindGrantPicker(element, append) {
  const target = element.querySelector("[data-grant-picker]");
  const effects = element.matches("[data-reward-drop]");
  target?.addEventListener("click", () =>
    observe(
      openItemPicker(
        "PickGrantedItem",
        async (uuid) => {
          const source = await visibleRewardSource(uuid);
          if (!source || (!effects && source.documentName !== "Item"))
            return "RewardSourceUnavailable";
          if (element.isConnected) append("source", { uuid });
        },
        { effects, target },
      ),
    ),
  );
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
  element
    .querySelector("[data-reward-add-source]")
    ?.addEventListener("click", () => append("source"));
  bindGrantPicker(element, append);
  bindRewardDrop(element, append);
  for (const selection of initial)
    if (!selection.tenderId || !element.querySelector("[data-currency-columns]"))
      append(selection.tenderId ? "currency" : "source", selection);
}
