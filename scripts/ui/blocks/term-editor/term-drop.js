import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";

export function bindTermDrop(target, { effects = false, resolve, add }) {
  const available = () =>
    target.isConnected &&
    !target.matches(":disabled, [aria-disabled=true]") &&
    !target.closest("[hidden], [data-step-inactive], [inert]");
  const invalid = effects ? "RewardSourceUnavailable" : "ItemSourceRequired";

  async function accept(uuid) {
    if (!available()) return;

    const source = uuid && (await resolve(uuid));

    if (!available()) return;
    if (!source) return ui.notifications.warn(translate(invalid));
    add(source);
  }

  const submit = (uuid) => observe(accept(uuid));

  target.addEventListener("paste", (event) => {
    const uuid = event.clipboardData?.getData("text/plain").trim();

    if (!uuid || !available()) return;
    event.preventDefault();
    submit(uuid);
  });
  target.addEventListener("dragover", (event) => event.preventDefault());
  target.addEventListener("drop", (event) => {
    event.preventDefault();
    event.stopPropagation();
    submit(droppedSource(event, effects));
  });
}

function droppedSource(event, effects) {
  const drag = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);

  return (
    (drag.type === "Item" || (effects && ["ActiveEffect", "RollTable"].includes(drag.type))) &&
    drag.uuid
  );
}
