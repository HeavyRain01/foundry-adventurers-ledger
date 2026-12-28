import { responseComment } from "../../domains/transactions/invoices/invoice-core.js";
import { observe } from "../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../templates/dom.js";

export async function renderResponseWhisper(response, element, openOccurrence, current) {
  const content = element.querySelector(".message-content");

  if (!content) return;

  const body = await renderDialogContent("response-whisper", {
    comment: responseComment(response),
  });

  if (!current()) return;
  body.querySelector("button").onclick = () => {
    if (current()) observe(openOccurrence(response.invoiceId));
  };
  content.append(...body.children);
}
