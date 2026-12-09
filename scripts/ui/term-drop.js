import { observe, translate } from "./dialogs.js";
import { openItemPicker } from "./item-picker.js";

export function bindTermDrop(target, { effects = false, resolve, add, pickerTitle }) {
  const available = () =>
    target.isConnected && !target.matches(":disabled") && !target.closest("[hidden]");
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
  const title = pickerTitle ?? (effects ? "PickRewardSource" : "PickChargedItem");
  target.addEventListener("click", () =>
    observe(openItemPicker(title, accept, { effects, target })),
  );
}

function droppedSource(event, effects) {
  const drag = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
  return (drag.type === "Item" || (effects && drag.type === "ActiveEffect")) && drag.uuid;
}
