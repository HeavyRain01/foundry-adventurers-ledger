import { SharedStatus } from "./shared-options-core.js";
import { resolvedRollInvoice } from "../issuance/roll-delivery-core.js";
import { createSharedQuote } from "./terms/shared-quote-core.js";
import { sharedDraft } from "./terms/shared-preview-core.js";
import { termProblems } from "./terms/shared-draft-core.js";
import { prepareLoot } from "./loot/party-loot-core.js";
import { initialOffers } from "./terms/party-start-core.js";
import { fundPrices } from "./split/party-funding-core.js";
import { rememberBalance } from "./split/party-reset-core.js";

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
  if (!record || record.status !== SharedStatus.PENDING) return record;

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

      return { ...schedule, status: SharedStatus.PAUSED, rollFailed: true };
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
  if (record.status === SharedStatus.SCHEDULED) return fundPrices(record, access.paymentState);

  return publishShared(record, repository, authorId);
}
