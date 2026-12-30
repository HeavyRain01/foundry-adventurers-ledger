import { bindTableDrop } from "../../blocks/roll-table-drop/roll-table-drop.js";
import { bindQuoteDraws } from "./quote-table-inputs.js";

export function bindCustomTable(form, service, saved) {
  const slot = form.querySelector("[data-custom-table-slot]");
  const label = slot.querySelector("[data-drop-prompt]");
  const panel = slot.querySelector("[data-custom-table-result]");
  const row = panel.querySelector("[data-quote-table]");
  const name = row.querySelector("small");
  const start = bindQuoteDraws(form, service);

  function set(tableId, tableName, inputs) {
    const restoreFocus = slot.contains(document.activeElement);

    panel.hidden = !tableId;
    label.hidden = !!tableId;
    name.textContent = tableName;
    row.dataset.quoteTable = tableId;
    start(inputs);
    if (restoreFocus) (tableId ? slot.querySelector("[data-remove-custom-table]") : label).focus();
    slot.dispatchEvent(new Event("input", { bubbles: true }));
  }

  const cancelLookup = bindTableDrop(slot, set);

  slot.querySelector("[data-remove-custom-table]").addEventListener("click", () => {
    cancelLookup();
    set("", "");
  });
  if (saved)
    set(saved.tableId, saved.tableName, {
      rollTable: saved.html ? { value: saved.result, html: saved.html } : saved.result,
    });
}

export function customTableDraft(form) {
  const row = form.querySelector("[data-custom-table-result]:not([hidden]) [data-quote-table]");

  if (!row) return {};

  return {
    customTable: {
      tableId: row.dataset.quoteTable,
      tableName: row.querySelector("small").textContent,
      result: row.dataset.value,
      ...(row.dataset.drawHtml && { html: row.dataset.drawHtml }),
      templateFormat:
        form.querySelector("textarea[name=description]").dataset.descriptionFormat ?? "",
      template: form.querySelector("textarea[name=description]").value,
    },
  };
}
