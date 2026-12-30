import { dateFieldCommand } from "../../input/native-controls.js";
import { changedFields, leavePanel, registerEditor } from "../workspace/editor-guard.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";

export function guardSchedule(host, edit, back, list) {
  const changed = changedFields(host);

  registerEditor(host, {
    schedule: true,
    subject: () => translate("SchedulesMenu") + " / " + edit.record.name,
    changed: () => Boolean(edit.record.restoreTarget) || changed(),
    save: () => edit.review?.(),
    discard: () => back(),
  });

  const leave = () => leavePanel(host.closest("[data-manager-panel]"));

  host.querySelector("[data-card-ancestor]").onclick = () => observe(leave());
  host.querySelector("[data-card-collection]").onclick = () =>
    observe(leave().then((allowed) => allowed && list()));
  host.querySelector("[data-schedule-discard]").onclick = () => observe(leave());
  host.addEventListener("keydown", (event) => {
    if (
      dateFieldCommand(event) !== "close" ||
      event.defaultPrevented ||
      host.querySelector("dialog[open]")
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    observe(leave());
  });
}
