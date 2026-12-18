import { MAX_REWARD_LINES } from "../core/loot.js";
import { isRewardItem } from "../catalog/reward-terms-core.js";
import { visibleRewardSource } from "../invoices/foundry-rewards.js";
import { observe, translate } from "./dialogs.js";

export function secretFlag(row) {
  return row.querySelector("[data-secret-reward]")?.checked ? { secret: true } : {};
}

function bindCompactCurrencies(element) {
  const picker = element.querySelector("[data-add-reward]");
  if (!picker) return;
  const inputs = [...element.querySelectorAll("[data-currency-amount]")];
  const sync = () => {
    inputs.forEach((input, index) => {
      const row = input.closest(".invoices-currency-amount");
      if (input.value || input.validity.badInput) row.dataset.selected = "";
      picker.options[index + 1].disabled = input.disabled || row.hasAttribute("data-selected");
    });
    picker.disabled = [...picker.options].slice(1).every((option) => option.disabled);
  };
  picker.addEventListener("change", () => {
    if (!picker.value) return;
    const input = inputs[Number(picker.value)];
    picker.value = "";
    input.closest(".invoices-currency-amount").dataset.selected = "";
    input.focus();
  });
  for (const button of element.querySelectorAll("[data-clear-reward]"))
    button.addEventListener("click", () => clearCurrency(button, picker));
  element.addEventListener("input", sync);
  element.addEventListener("change", sync);
  sync();
}

function clearCurrency(button, picker) {
  const row = button.closest(".invoices-currency-amount");
  const input = row.querySelector("[data-currency-amount]");
  input.value = "";
  row.querySelector("[data-secret-reward]").checked = false;
  delete row.dataset.selected;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  picker.focus();
}

export function bindVisibility(element) {
  bindCompactCurrencies(element);
  for (const input of element.querySelectorAll("[data-currency-amount]")) {
    const toggle = input.closest(".invoices-currency-amount").querySelector("[data-secret-reward]");
    toggle.setAttribute(
      "aria-label",
      translate("SecretNamed", { name: input.dataset.currencyLabel }),
    );
    const update = () => {
      toggle.parentElement.hidden = !input.value;
      toggle.disabled = !input.value;
    };
    input.addEventListener("input", update);
    input.addEventListener("change", update);
    update();
  }
}

export async function rewardSource(uuid) {
  if (!game.user.isGM) return null;
  if (!uuid?.includes("RollTable.")) return visibleRewardSource(uuid);
  const table = await foundry.utils.fromUuid(uuid).catch(() => null);
  return table?.documentName === "RollTable" && table.visible ? table : null;
}

export function addLoot(element, append, source) {
  const invalid = element.querySelector("[data-loot-invalid]");
  const selection = { lootTableUuid: source.uuid };
  if (!invalid) return append("loot", selection)?.querySelector("input").focus();
  const pulls = invalid.querySelector("[data-loot-pulls]");
  const amount = invalid.querySelector("[name=rewardAmount]").value;
  setLoot(invalid, { ...selection, amount, pulls: pulls.value });
  pulls.focus();
}

export function setLoot(row, { lootTableUuid, amount = 1, pulls = 1 }) {
  row.dataset.lootTableUuid = lootTableUuid;
  const count = row.querySelector("[data-loot-pulls]");
  count.max = String(MAX_REWARD_LINES);
  count.value = pulls;
  const input = row.querySelector("[name=rewardAmount]");
  input.value = amount;
  input.setCustomValidity(translate("LootInvalid"));
  observe(validateLoot(row, input, lootTableUuid));
}

async function validateLoot(row, input, uuid) {
  const table = await rewardSource(uuid);
  if (row.dataset.lootTableUuid !== uuid) return;
  const valid =
    table?.results.size && table.results.every((entry) => isRewardItem(entry.documentUuid));
  row.querySelector("[data-loot-name]").textContent = table?.name ?? translate("Unavailable");
  row.querySelector("[data-loot-help]").textContent = translate(valid ? "LootRule" : "LootInvalid");
  row.toggleAttribute("data-loot-invalid", !valid);
  input.setCustomValidity(valid ? "" : translate("LootInvalid"));
  const section = row.closest("[data-rewards]");
  if (!section) return;
  row.dispatchEvent(new Event("change", { bubbles: true }));
}
