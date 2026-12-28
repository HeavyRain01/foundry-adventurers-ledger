import { createSnapshot, parseDescription, responseDecision } from "./invoice-core.js";
import { canFinalizePayment, finalizePayment, pay } from "./invoice-payment.js";
import {
  needsPaymentReview,
  recordPaymentReview,
  recordResponseEvent,
  responseFinisher,
} from "./response-history.js";
import { hasStatusEvent } from "./status-history-core.js";
import { collectPrice } from "../domains/currencies/tenders/tender-core.js";
import { priceLines } from "./invoice-core.js";
import { freezeRollTerms } from "./roll-delivery-core.js";

async function preview(repository, details) {
  const { actorId, recipientId, description, descriptionFormat, selections } = details;
  if (!repository.isGM()) return { error: "Forbidden" };
  const text = parseDescription(description, descriptionFormat);
  const actor = repository.actor(actorId);
  const recipient = repository.user(recipientId);
  if (text === null) return { error: "InvalidInvoiceDescription" };
  if (!repository.owns(actor, recipient)) return { error: "InvalidRecipient" };
  const tenders = repository.tenders();
  const lines = collectPrice(selections, tenders);
  if (!lines) return { error: "InvalidDetails" };
  return prepareSnapshot(
    repository,
    { ...details, actor, recipient, description: text, lines },
    tenders,
  );
}

async function prepareSnapshot(repository, details, tenders) {
  const { lines, rewardSelections = [] } = details;
  const pending = details.catalog?.rollPlan?.rewards ?? [];
  // Resolve the minimum grant now to freeze the source without rolling.
  const selections = [
    ...rewardSelections,
    ...pending.map(({ tenderId, uuid, secret }) => ({
      ...(uuid ? { uuid } : { tenderId }),
      ...(secret === true && { secret }),
      amount: 1,
    })),
  ];
  const resolved = selections.length ? await repository.resolveRewards(selections, tenders) : [];
  if (!resolved) return { error: "RewardSourceUnavailable" };
  const rewards = resolved.slice(0, rewardSelections.length);
  const catalog = freezeRollTerms(details.catalog, tenders, resolved.slice(rewards.length));
  if (details.catalog && !catalog) return { error: "CatalogTenderUnavailable" };
  if (!lines.length && !resolved.length && !catalog?.rollPlan?.charges.length)
    return { error: "InvalidDetails" };
  return {
    snapshot: createSnapshot({
      ...details,
      rewards,
      catalog,
      exchange: await repository.quoteExchange?.(details, [...lines, ...rewards], tenders),
      linkedVersions: repository.linkedVersions?.(details),
    }),
  };
}

function retarget(repository, snapshot, actor, recipient) {
  if (!repository.isGM()) return { error: "Forbidden" };
  if (!repository.owns(actor, recipient)) return { error: "InvalidRecipient" };
  return {
    snapshot: createSnapshot({ ...snapshot, lines: priceLines(snapshot), actor, recipient }),
  };
}

async function confirmQuote(repository, details, expected) {
  const prepared = await preview(repository, details);
  if (!prepared.error && expected && JSON.stringify(prepared.snapshot) !== JSON.stringify(expected))
    return { error: "CatalogPreviewChanged" };
  return prepared;
}

async function issue(repository, details, expected, onIssued) {
  const { error, snapshot } = await confirmQuote(repository, details, expected);
  if (error) return error;
  const saved = await repository.save(snapshot);
  if (saved?.held) return "HeldRoll";
  if (saved?.error) return saved.error;
  if (!saved) {
    throw Error("Could not save the issued invoice.");
  }
  onIssued?.(snapshot, saved.id);
  return null;
}

async function process(repository, response) {
  if (!repository.isAuthority()) return;
  const invoice = await repository.read(repository.document(response.invoiceId));
  if (!invoice || invoice.snapshot.recipientId !== response.authorId) return;
  if (response.decision === "view" && hasStatusEvent(invoice, "viewed")) return;
  if (
    response.decision !== "view" &&
    !canFinalizePayment(invoice, response) &&
    !needsPaymentReview(invoice, response) &&
    !responseDecision(invoice, response, response.authorId, true)
  )
    return;
  return repository.withActorLock(invoice.snapshot.actorId, () =>
    processLocked(repository, response),
  );
}

async function applyResponse(repository, invoice, response, finish) {
  const recipient = repository.user(response.authorId);
  const actor = await repository.freshActor(invoice.snapshot.actorId);
  if (!repository.isAuthority()) return;
  const owns = repository.owns(actor, recipient);
  const decision = responseDecision(invoice, response, response.authorId, owns);
  if (decision === null) return;
  if (decision !== "processing") return finish(decision);
  try {
    return await pay(repository, { actor, recipient, invoice, response, finish });
  } finally {
    const latest = await repository.read(repository.document(response.invoiceId));
    if (latest && !canFinalizePayment(latest, response) && needsPaymentReview(latest, response))
      await recordPaymentReview(repository, response);
  }
}

async function processLocked(repository, response) {
  const document = await repository.freshDocument(response.invoiceId);
  const invoice = await repository.read(document);
  if (invoice?.snapshot.recipientId !== response.authorId || !repository.isAuthority()) return;
  if (response.decision === "view") return recordView(repository, document, invoice, response);
  const finish = responseFinisher(repository, document, invoice, response);
  if (canFinalizePayment(invoice, response))
    return finalizePayment(invoice, invoice.payment, finish, true);
  if (needsPaymentReview(invoice, response)) return recordPaymentReview(repository, response);
  return applyResponse(repository, invoice, response, finish);
}

async function recordView(repository, document, invoice, response) {
  if (hasStatusEvent(invoice, "viewed")) return;
  const actor = await repository.freshActor(invoice.snapshot.actorId);
  if (!repository.isAuthority() || !repository.owns(actor, repository.user(response.authorId)))
    return;
  return repository.outcome(
    document,
    recordResponseEvent(repository, invoice, "viewed", response, response.authorId),
  );
}

export function createInvoiceService(repository) {
  let responseQueue = Promise.resolve();
  function runExclusive(task) {
    const next = responseQueue.then(task);
    responseQueue = next.catch(() => {});
    return next;
  }
  return {
    issue: (details, expected, onIssued) => issue(repository, details, expected, onIssued),
    preview: (details) => preview(repository, details),
    confirmQuote: (details, expected) => confirmQuote(repository, details, expected),
    retarget: (snapshot, actorId, recipientId) =>
      retarget(repository, snapshot, repository.actor(actorId), repository.user(recipientId)),
    async refreshQuote(snapshot) {
      if (!repository.isGM()) return { error: "Forbidden" };
      return retarget(
        repository,
        snapshot,
        await repository.freshActor(snapshot.actorId),
        repository.user(snapshot.recipientId),
      );
    },
    enqueue: (response) => runExclusive(() => process(repository, response)),
    runExclusive,
  };
}
