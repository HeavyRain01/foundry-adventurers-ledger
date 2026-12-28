import {
  estimatedRollInvoice,
  resolvedRollInvoice,
} from "../domains/transactions/issuance/roll-delivery-core.js";
import { createSharedQuote } from "./shared-quote-core.js";
import { scheduleSharedQuote } from "./shared-delivery-core.js";
import { termProblems } from "./shared-draft-core.js";
import { prepareLoot } from "./party-loot-core.js";
import { initialOffers } from "./party-start-core.js";
import { fundPrices } from "./party-funding-core.js";
import { rememberBalance } from "./party-reset-core.js";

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

// Preserve proposals only for unchanged columns. Converted units and indices can
// change when an actual roll replaces the estimate, including a zero after adjustment.
function restoreFixedColumns(draft, issued) {
  for (const side of ["lines", "rewards"]) {
    const start = side === "lines" ? 0 : issued.snapshot.lines.length;
    const previous = side === "lines" ? 0 : draft.snapshot.lines.length;
    const before = draft.snapshot[side];
    for (const [index, line] of issued.snapshot[side].entries()) {
      if (JSON.stringify(line) !== JSON.stringify(before[index])) continue;
      for (const [rank, share] of issued.shares.entries()) {
        const source = draft.shares[rank];
        share.amounts[start + index] = source.amounts[previous + index];
        if (source.fixed?.includes(previous + index)) (share.fixed ??= []).push(start + index);
      }
    }
  }
}

function actualSplit(record, rolls, access) {
  const quote = resolvedRollInvoice(record.deferredQuote, rolls);
  if (!quote || termProblems(quote).length) return null;
  const { approval, weights } = record.snapshot;
  const group = { id: record.id, quote, recipients: record.shares, split: true, approval, weights };
  const issued = createSharedQuote(group, access.paymentState);
  if (!issued || !access.sourcesAvailable(issued.snapshot)) return null;
  restoreFixedColumns(record, issued);
  const { deferredQuote, loot, rollFailed, ...metadata } = record;
  return prepareLoot({ ...metadata, ...issued, revision: record.revision });
}

export async function publishShared(record, repository, authorId) {
  if (!record || record.status !== "pending") return record;
  let access = repository.access(authorId);
  if (record.deferredQuote) {
    if (!repository.isAuthority() || !access.isGM) return null;
    const rolls = await repository.rollInputs(record.deferredQuote);
    access = repository.access(authorId);
    if (!repository.isAuthority() || !access.isGM) return null;
    const issued = actualSplit(record, rolls, access);
    if (!issued) {
      if (!record.timer) return { error: "Shared.RollFailed" };
      const { issuedAt, ...schedule } = record;
      return { ...schedule, status: "paused", rollFailed: true };
    }
    record = issued;
  }
  return rememberBalance(fundPrices(record, access.paymentState));
}

export async function startShared(group, timer, repository, authorId) {
  const access = repository.access(authorId);
  if (!access.isGM) return null;
  const record = sharedDraft(group, access, timer);
  if (
    !record ||
    !record.shares.every((share) => access.ownsActor(share.recipientId, share.actorId))
  )
    return null;
  if (!access.sourcesAvailable(record.snapshot) || !initialOffers(record, group.offers))
    return null;
  if (record.deferredQuote && repository.verifySources && !(await repository.verifySources(record)))
    return null;
  if (record.status === "scheduled") return fundPrices(record, access.paymentState);
  return publishShared(record, repository, authorId);
}
