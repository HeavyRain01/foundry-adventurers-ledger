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

function tableOptions(picker) {
  picker.replaceChildren(picker.options[0]);
  for (const table of game.tables) {
    if (table.visible) picker.add(new Option(table.name, table.uuid));
  }
  for (const pack of game.packs) {
    if (pack.documentName !== "RollTable" || !pack.visible) continue;
    for (const entry of pack.index) {
      picker.add(new Option(pack.title + " · " + entry.name, pack.getUuid(entry._id)));
    }
  }
}

export function bindLootPicker(element, append) {
  const picker = element.querySelector("[data-loot-picker]");
  picker.addEventListener("focus", () => tableOptions(picker));
  tableOptions(picker);
  let revision = 0;
  async function choose(uuid, attempt) {
    const table = await rewardSource(uuid);
    if (
      attempt !== revision ||
      !picker.isConnected ||
      picker.matches(":disabled") ||
      picker.closest("[hidden]")
    )
      return;
    if (!table?.visible) return ui.notifications.warn(translate("LootInvalid"));
    const invalid = element.querySelector("[data-loot-invalid]");
    if (invalid) {
      const input = invalid.querySelector("input");
      setLoot(invalid, { lootTableUuid: table.uuid, amount: input.value });
      input.focus();
    } else append("loot", { lootTableUuid: table.uuid })?.querySelector("input")?.focus();
  }
  picker.addEventListener("change", () => {
    const uuid = picker.value;
    picker.value = "";
    if (uuid) observe(choose(uuid, ++revision));
  });
}

export function setLoot(row, { lootTableUuid, amount = 1 }) {
  row.dataset.lootTableUuid = lootTableUuid;
  const input = row.querySelector("input");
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
  syncPicker(section);
  row.dispatchEvent(new Event("change", { bubbles: true }));
}

export function syncPicker(section) {
  const picker = section.querySelector("[data-loot-picker]");
  const label = translate(
    section.querySelector("[data-loot-invalid]") ? "ReplaceLoot" : "ChooseLoot",
  );
  picker.options[0].textContent = label;
  picker.setAttribute("aria-label", label);
  picker.disabled =
    !section.querySelector("[data-loot-invalid]") &&
    section.querySelector("[data-term-drop]").getAttribute("aria-disabled") === "true";
}
