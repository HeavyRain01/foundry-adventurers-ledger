import { observe, translate } from "./dialogs.js";

export function bindTableDrop(slot, accept) {
  let revision = 0;
  async function resolve(uuid, attempt) {
    slot.dataset.tableLookup = "pending";
    slot.dispatchEvent(new Event("input", { bubbles: true }));
    const table = uuid && (await foundry.utils.fromUuid(uuid).catch(() => null));
    if (attempt !== revision) return;
    delete slot.dataset.tableLookup;
    if (!slot.isConnected || slot.closest("[hidden]")) return;
    if (table?.documentName !== "RollTable" || !table.visible) {
      slot.dispatchEvent(new Event("input", { bubbles: true }));
      return ui.notifications.warn(translate("CatalogTableUnavailable"));
    }
    accept(table.pack ? table.uuid : table.id, table.name);
    slot.dispatchEvent(new Event("input", { bubbles: true }));
  }
  slot.addEventListener("dragover", (event) => event.preventDefault());
  slot.addEventListener("drop", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const drag = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
    observe(resolve(drag.type === "RollTable" && drag.uuid, ++revision));
  });
  return () => {
    revision++;
    delete slot.dataset.tableLookup;
  };
}
