import { loadResponses, readResponse } from "../invoices/foundry-invoices.js";
import { reportError } from "../ui/dialogs.js";
import { isAuthority } from "./invoice-repository.js";

export function createResponseHandler(service, vault) {
  let incoming = Promise.resolve();
  async function read(message, creatorId) {
    if (!isAuthority()) return;
    const response = await readResponse(message, vault.openResponse);
    if (response && (!creatorId || response.authorId === creatorId)) {
      return service.enqueue(response);
    }
  }

  function receive(message, creatorId) {
    const next = incoming.then(() => read(message, creatorId));
    incoming = next.catch(() => {});
    return next;
  }

  async function catchUp() {
    if (!isAuthority()) return;
    const messages = await loadResponses();
    for (const message of messages.sort((first, second) => first.timestamp - second.timestamp))
      await receive(message).catch(reportError);
  }
  return { receive, catchUp };
}
