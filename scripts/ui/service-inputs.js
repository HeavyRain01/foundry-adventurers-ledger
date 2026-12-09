import { bindTableDrop } from "./roll-table-drop.js";
import { observe, translate } from "./dialogs.js";

export function parameterRows(values) {
  const types = values.getAll("parameterType");
  const options = values.getAll("parameterChoices");
  const tables = values.getAll("parameterTable");
  const formulas = values.getAll("parameterFormula");
  return values.getAll("parameterName").map((name, index) => ({
    name: name.trim(),
    type: types[index],
    choices: options[index],
    tableId: tables[index],
    formula: formulas[index],
  }));
}

export function bindServiceTable(slot) {
  const field = slot.querySelector("input, select");
  const prompt = slot.querySelector("[data-drop-prompt]");
  async function showSaved(tableId) {
    const table = tableId.startsWith("Compendium.")
      ? await foundry.utils.fromUuid(tableId).catch(() => null)
      : game.tables.get(tableId);
    if (field.value === tableId)
      prompt.textContent = table?.visible ? table.name : translate("Unavailable");
  }
  if (field.value) observe(showSaved(field.value));
  const cancel = bindTableDrop(slot, (tableId, name) => {
    if (field.disabled) return;
    if (field.options && ![...field.options].some((option) => option.value === tableId))
      field.add(new Option(name, tableId));
    field.value = tableId;
    prompt.textContent = name;
  });
  field.addEventListener("change", () => {
    cancel();
    observe(showSaved(field.value));
  });
  return cancel;
}

function bindParameterRow(row, sync) {
  row.querySelector("[data-parameter-remove]").addEventListener("click", () => {
    const next = row.nextElementSibling ?? row.previousElementSibling;
    const focus =
      next?.querySelector("[data-parameter-remove]") ??
      row.closest("[data-catalog-parameters]").parentElement.querySelector("[data-parameter-add]");
    row.remove();
    sync();
    focus?.focus();
  });
  bindParameterType(row);
}

function bindParameterType(row) {
  const type = row.querySelector('[name="parameterType"]');
  const choices = row.querySelector('[name="parameterChoices"]');
  const table = row.querySelector('[name="parameterTable"]');
  const formula = row.querySelector('[name="parameterFormula"]');
  if (table) bindServiceTable(table.parentElement);
  const syncType = () => {
    choices.closest("label").hidden = type.value !== "choice";
    if (formula) {
      formula.closest("label").hidden = type.value !== "inlineRoll";
      formula.setCustomValidity(
        type.value === "inlineRoll" && !foundry.dice.Roll.validate(formula.value)
          ? translate("InvalidRollFormula")
          : "",
      );
      formula.required = type.value === "inlineRoll";
    }
    if (table) {
      table.closest("label").hidden = type.value !== "rollTable";
      type.setCustomValidity(
        type.value === "rollTable" && !table.value ? translate("DropRollTable") : "",
      );
    }
  };
  table?.parentElement.addEventListener("input", syncType);
  formula?.addEventListener("input", syncType);
  type.addEventListener("change", syncType);
  syncType();
}

export function bindParameters(element) {
  const container = element.querySelector("[data-catalog-parameters]");
  if (!container) return;
  const legacy = element.querySelector('[data-service-table-drop] [name="tableId"]');
  if (legacy) bindServiceTable(legacy.parentElement);
  const template = element.querySelector("[data-parameter-template]");
  const add = element.querySelector("[data-parameter-add]");
  const sync = () => {
    add.disabled = container.children.length >= 24;
  };
  for (const row of container.children) bindParameterRow(row, sync);
  add.addEventListener("click", () => {
    const row = template.content.firstElementChild.cloneNode(true);
    container.append(row);
    bindParameterRow(row, sync);
    row.querySelector("input").focus();
    sync();
  });
  sync();
}
