import { translate } from "../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../templates/dom.js";

function draftHelp(page, kind) {
  if (page === "places" && kind === "Parent") return translate("DraftLinkHelp");

  return translate("Draft" + kind + "Help");
}

export async function ask(panel, draft) {
  const { subject, kind, save, discard } = draft;
  const body = await renderDialogContent("draft-dialog", {
    heading: translate("Draft" + kind + "Title"),
    message: draftHelp(panel.closest("[data-manager-panel]")?.dataset.managerPanel, kind),
    subject,
    transaction: !save,
    primary: translate(kind === "Schedule" ? "SaveSchedule" : "DraftSave"),
    save: Boolean(save),
    discard: Boolean(discard),
  });

  return promptDraft(panel, body.querySelector("dialog"));
}

function promptDraft(panel, dialog) {
  if (!panel.isConnected) return "cancel";

  const stage = panel.closest(".invoices-stage") ?? panel.closest(".application") ?? panel;

  if (stage.querySelector(".invoices-draft-dialog")) return "cancel";
  stage.append(dialog);
  for (const button of dialog.querySelectorAll("button"))
    button.onclick = () => dialog.close(button.value);

  const answer = new Promise((resolve) =>
    dialog.addEventListener(
      "close",
      () => {
        dialog.remove();
        resolve(dialog.returnValue);
      },
      { once: true },
    ),
  );

  dialog.addEventListener("keydown", (event) => event.stopPropagation());
  dialog.showModal();

  return answer;
}
