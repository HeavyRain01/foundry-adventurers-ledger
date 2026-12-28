import { readResponse } from "../invoices/foundry-invoices.js";
import { responseComment } from "../invoices/invoice-core.js";
import { observe } from "./dialogs.js";
import { renderDialogContent } from "./templates/dom.js";

export function registerResponseWhispers(open, openOccurrence) {
  Hooks.on("renderChatMessageHTML", (message, element) => {
    if (game.user.isGM) observe(renderWhisper(message, element, open, openOccurrence));
  });
}

async function renderWhisper(message, element, open, openOccurrence) {
  const response = await readResponse(message, open);

  if (!response || response.decision === "view") return;

  const content = element.querySelector(".message-content");

  if (!content) return;

  const body = await renderDialogContent("response-whisper", {
    comment: responseComment(response),
  });

  body.querySelector("button").onclick = () => observe(openOccurrence(response.invoiceId));
  content.append(...body.children);
}
