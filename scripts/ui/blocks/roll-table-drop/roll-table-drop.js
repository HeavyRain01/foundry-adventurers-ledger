import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";

function inactiveSlot(slot) {
  if (!slot.isConnected || slot.closest("[hidden], [data-step-inactive], [inert], :disabled")) {
    slot.dispatchEvent(new CustomEvent("input", { bubbles: true, detail: { composerSync: true } }));

    return true;
  }
}

export function bindTableDrop(slot, accept) {
  let revision = 0;

  async function resolve(uuid, attempt) {
    slot.dataset.tableLookup = "pending";
    slot.dispatchEvent(new Event("input", { bubbles: true }));

    const table = uuid && (await foundry.utils.fromUuid(uuid).catch(() => null));

    if (attempt !== revision) return;
    delete slot.dataset.tableLookup;
    if (inactiveSlot(slot)) return;
    if (table?.documentName !== "RollTable" || !table.visible) {
      slot.dispatchEvent(new Event("input", { bubbles: true }));

      return ui.notifications.warn(translate("CatalogTableUnavailable"));
    }
    accept(table.pack ? table.uuid : table.id, table.name);
    slot.dispatchEvent(new Event("input", { bubbles: true }));
  }

  bindSourceEvents(slot, (uuid) => observe(resolve(uuid, ++revision)));

  return () => {
    revision++;
    delete slot.dataset.tableLookup;
  };
}

function bindSourceEvents(slot, submit) {
  slot.addEventListener("paste", (event) => {
    if (event.target.closest('input, textarea, [contenteditable="true"]')) return;

    const uuid = event.clipboardData?.getData("text/plain").trim();

    if (!uuid || inactiveSlot(slot)) return;
    event.preventDefault();
    submit(uuid);
  });
  slot.addEventListener("dragover", (event) => event.preventDefault());
  slot.addEventListener("drop", (event) => {
    event.preventDefault();
    event.stopPropagation();

    const drag = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);

    submit(drag.type === "RollTable" && drag.uuid);
  });
}
