import { observe, translate } from "./dialogs.js";

export function bindTermDrop(target, { effects = false, resolve, add }) {
  const available = () =>
    target.isConnected &&
    !target.matches(":disabled, [aria-disabled=true]") &&
    !target.closest("[hidden]");
  const invalid = effects ? "RewardSourceUnavailable" : "ItemSourceRequired";
  async function accept(uuid) {
    if (!available()) return;
    const source = uuid && (await resolve(uuid));
    if (!available()) return;
    if (!source) return invalid;
    add(source);
  }
  target.addEventListener("dragover", (event) => event.preventDefault());
  target.addEventListener("drop", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const uuid = droppedSource(event, effects);
    observe(
      accept(uuid).then((error) => {
        if (error) ui.notifications.warn(translate(error));
      }),
    );
  });
}

function droppedSource(event, effects) {
  const drag = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
  return (
    (drag.type === "Item" || (effects && ["ActiveEffect", "RollTable"].includes(drag.type))) &&
    drag.uuid
  );
}
