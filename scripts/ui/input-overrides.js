import { parseParameters } from "../catalog/catalog-terms-core.js";
import { bindServiceTable } from "./service-inputs.js";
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
  const table = editor.querySelector("[data-variation-table]");
  if (table) {
    const cancel = bindServiceTable(table.parentElement);
    editor.querySelector("[data-variation-mode=description]").addEventListener("change", cancel);
  }
  for (const row of editor.querySelectorAll("[data-override-input]")) {
    const toggle = row.querySelector("[type=checkbox]");
    const field = row.querySelector("[data-input-value]");
    const slot = row.querySelector("[data-service-table-drop]");
    const cancelLookup = slot && bindServiceTable(slot);
    const sync = () => {
      if (cancelLookup) cancelLookup();
      field.disabled = !toggle.checked;
      (slot ?? field).hidden = !toggle.checked;
    };
    toggle.addEventListener("change", sync);
    sync();
  }
}

export function readInputOverrides(editor) {
  if (editor.querySelector("[data-service-table-drop][data-table-lookup]")) return null;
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
