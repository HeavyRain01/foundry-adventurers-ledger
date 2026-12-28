import { estimatedRollInvoice } from "../../issuance/roll-delivery-core.js";
import { createSharedQuote } from "./shared-quote-core.js";
import { scheduleSharedQuote } from "./shared-delivery-core.js";
import { termProblems } from "./shared-draft-core.js";
import { prepareLoot } from "../loot/party-loot-core.js";

// Only an unresolved GM draft or private schedule may contain projected quantities.
export function sharedDraft(group, access, timer) {
  const { quote } = group;
  const deferred = quote.catalog?.rollPlan;

  if (deferred && (!group.split || termProblems(quote).length)) return null;

  const draft = deferred
    ? { ...group, projected: true, quote: estimatedRollInvoice(quote) }
    : { ...group, projected: false };

  if (!draft.quote) return null;

  const record =
    timer === undefined
      ? createSharedQuote(draft, access.paymentState)
      : scheduleSharedQuote(draft, timer, access);

  if (!record) return null;
  if (deferred) record.deferredQuote = quote;

  return prepareLoot(record);
}
