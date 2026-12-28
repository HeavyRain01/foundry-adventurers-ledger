import { RESPONSE_DECISION } from "./invoice-options-core.js";
import { responseRetryKey } from "./invoice-core.js";
import { RESPONSE_EVENT, hasStatusEvent } from "./status-history-core.js";

/** Share view deduplication across panes. A successful send confirms only the private message. */
export function createPlayerResponseService({ read, eligible, send, reportError }) {
  const viewed = new Set();

  async function recordView(invoice) {
    if (viewed.has(invoice.id) || hasStatusEvent(invoice, RESPONSE_EVENT.VIEWED)) return;
    viewed.add(invoice.id);
    try {
      if (await send(invoice.id, { decision: RESPONSE_DECISION.VIEW })) return;
    } catch (error) {
      reportError(error);
    }
    viewed.delete(invoice.id);
  }

  async function submit(displayed, choice, current) {
    const invoice = await read(displayed.id);

    if (!current() || !eligible(invoice)) return false;

    const retryKey = responseRetryKey(invoice);

    if (retryKey !== responseRetryKey(displayed)) return false;

    return Boolean(await send(invoice.id, { ...choice, retryKey }));
  }

  return { recordView, submit };
}
