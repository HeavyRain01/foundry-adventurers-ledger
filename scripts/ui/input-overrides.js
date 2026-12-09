import { parseParameters } from "../catalog/catalog-terms-core.js";
import { bindTableDrop } from "./roll-table-drop.js";
import { tableName } from "./table-reference.js";
import { translate } from "./dialogs.js";

export function overrideFields(parameters, overrides, tables) {
  return parameters
    .filter((row) => ["choice", "rollTable"].includes(row.type))
    .map((row) => {
      const saved = overrides?.find((input) => input.name === row.name && input.type === row.type);
      const definition = saved ?? row;
      const choices = tables.filter((table) => table.id);
      if (definition.tableId && !choices.some((table) => table.id === definition.tableId))
        choices.push({
          id: definition.tableId,
          label: tableName(definition.tableId) ?? translate("Unavailable"),
        });
      return {
        name: row.name,
        source: row.sourceName,
        type: row.type,
        active: Boolean(saved),
        choice: row.type === "choice",
        choices: definition.options?.join(", "),
        inherited: row.type === "choice" ? row.options.join(", ") : tableName(row.tableId),
        tables: choices.map((table) => ({ ...table, selected: table.id === definition.tableId })),
      };
    });
}

export function bindInputOverrides(editor) {
  for (const row of editor.querySelectorAll("[data-override-input]")) {
    const toggle = row.querySelector("[type=checkbox]");
    const field = row.querySelector("[data-input-value]");
    const cancelLookup =
      field.tagName === "SELECT" &&
      bindTableDrop(field, (tableId, name) => {
        if (!toggle.checked || field.disabled) return;
        if (![...field.options].some((option) => option.value === tableId))
          field.add(new Option(name, tableId));
        field.value = tableId;
      });
    const sync = () => {
      if (cancelLookup) cancelLookup();
      field.disabled = field.hidden = !toggle.checked;
    };
    toggle.addEventListener("change", sync);
    sync();
  }
}

export function readInputOverrides(editor) {
  const rows = [...editor.querySelectorAll("[data-override-input]")];
  return parseParameters(
    rows
      .filter((row) => row.querySelector("[type=checkbox]").checked)
      .map((row) => {
        const { overrideInput: name, inputType: type } = row.dataset;
        const { value: replacement } = row.querySelector("[data-input-value]");
        return { name, type, choices: replacement, tableId: replacement };
      }),
  );
}
