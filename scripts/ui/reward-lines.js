import { droppedRewardUuid } from "../invoices/foundry-rewards.js";
import { MAX_REWARD_LINES } from "../invoices/reward-core.js";
import { openItemPicker } from "./item-picker.js";
import { observe, translate } from "./dialogs.js";

export function selectedRewards(form) {
  return Array.from(form.querySelectorAll("[data-reward-lines] > div"), (row) => {
    const amount = row.querySelector('[name="rewardAmount"]').value;
    const tender = row.querySelector('[name="rewardTender"]');
    return tender
      ? { tenderId: tender.value, amount }
      : { uuid: row.querySelector('[name="rewardUuid"]').value, amount };
  });
}

function setSelection(row, selection) {
  row.querySelector('[name="rewardAmount"]').value = selection.amount ?? 1;
  const currency = row.querySelector('[name="rewardTender"]');
  if (!currency) {
    row.querySelector('[name="rewardUuid"]').value = selection.uuid ?? "";
  } else if (selection.tenderId) {
    if (!Array.from(currency.options).some((option) => option.value === selection.tenderId))
      currency.add(new Option(translate("Unavailable"), selection.tenderId));
    currency.value = selection.tenderId;
  }
}

function rewardRows(element) {
  const rows = element.querySelector("[data-reward-lines]");
  const override = element.querySelector('[name="overrideRewards"]');
  const buttons = element.querySelectorAll(
    "[data-reward-add-currency], [data-reward-add-source], [data-grant-picker]",
  );
  const full = () => rows.children.length >= MAX_REWARD_LINES;
  const changed = () => {
    for (const button of buttons) button.disabled = full();
    rows.dispatchEvent(new Event("change", { bubbles: true }));
  };
  function append(type, selection = {}) {
    if (full()) return;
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

export function bindRewards(root, initial = []) {
  const element = root.querySelector("[data-rewards]");
  if (!element) return;
  const append = rewardRows(element);
  element
    .querySelector("[data-reward-add-currency]")
    ?.addEventListener("click", () => append("currency"));
  element
    .querySelector("[data-reward-add-source]")
    .addEventListener("click", () => append("source"));
  element.querySelector("[data-grant-picker]").addEventListener("click", () =>
    observe(
      openItemPicker("PickGrantedItem", async (uuid) => {
        const item = await foundry.utils.fromUuid(uuid).catch(() => null);
        if (item?.documentName !== "Item" || !item.visible) return "RewardSourceUnavailable";
        if (element.isConnected) append("source", { uuid });
      }),
    ),
  );
  const drop = element.querySelector("[data-reward-drop]");
  drop.addEventListener("dragover", (event) => event.preventDefault());
  drop.addEventListener("drop", (event) => {
    event.preventDefault();
    const uuid = droppedRewardUuid(event);
    if (uuid) append("source", { uuid });
    else ui.notifications.warn(translate("RewardSourceUnavailable"));
  });
  for (const selection of initial) append(selection.tenderId ? "currency" : "source", selection);
}
