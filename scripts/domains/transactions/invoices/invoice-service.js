import { INVOICE_STATUS, RESPONSE_DECISION } from "./invoice-options-core.js";
import { responseDecision } from "./invoice-core.js";
import { preview, confirmQuote, retarget } from "../quotes/quote-service.js";
import { canFinalizePayment, finalizePayment, pay } from "../settlement/invoice-payment.js";
import {
  needsPaymentReview,
  recordPaymentReview,
  recordResponseEvent,
  responseFinisher,
} from "./response-history.js";
import { RESPONSE_EVENT, hasStatusEvent } from "./status-history-core.js";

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

  if (!invoice || !repository.isAuthority() || invoice.snapshot.recipientId !== response.authorId)
    return;
  if (
    response.decision === RESPONSE_DECISION.VIEW &&
    hasStatusEvent(invoice, RESPONSE_EVENT.VIEWED)
  )
    return;
  if (
    response.decision !== RESPONSE_DECISION.VIEW &&
    !canFinalizePayment(invoice, response) &&
    !needsPaymentReview(invoice, response) &&
    !responseDecision(invoice, response, response.authorId, true)
  )
    return;

  const { actorId } = invoice.snapshot;

  return repository.withActorLock(actorId, () => processLocked(repository, response, actorId));
}

async function applyResponse(repository, invoice, response, finish) {
  const actor = await repository.freshActor(invoice.snapshot.actorId);
  const recipient = repository.user(response.authorId);

  if (!repository.isAuthority()) return;

  const owns = repository.owns(actor, recipient);
  const decision = responseDecision(invoice, response, response.authorId, owns);

  if (decision === null) return;
  if (decision !== INVOICE_STATUS.PROCESSING) return finish(decision);
  try {
    return await pay(repository, { actor, recipient, invoice, response, finish });
  } finally {
    const latest = await repository.read(repository.document(response.invoiceId));

    if (latest && !canFinalizePayment(latest, response) && needsPaymentReview(latest, response))
      await recordPaymentReview(repository, response);
  }
}

async function processLocked(repository, response, actorId) {
  const document = await repository.freshDocument(response.invoiceId);
  const invoice = await repository.read(document);

  if (!repository.isAuthority() || invoice?.snapshot.actorId !== actorId) return;
  if (invoice.snapshot.recipientId !== response.authorId) return;
  if (response.decision === RESPONSE_DECISION.VIEW)
    return recordView(repository, document, invoice, response);

  const finish = responseFinisher(repository, document, invoice, response);

  if (canFinalizePayment(invoice, response))
    return finalizePayment(repository, invoice, invoice.payment, finish, true);
  if (needsPaymentReview(invoice, response)) return recordPaymentReview(repository, response);

  return applyResponse(repository, invoice, response, finish);
}

async function recordView(repository, document, invoice, response) {
  if (hasStatusEvent(invoice, RESPONSE_EVENT.VIEWED)) return;

  const actor = await repository.freshActor(invoice.snapshot.actorId);

  if (!repository.isAuthority() || !repository.owns(actor, repository.user(response.authorId)))
    return;

  return repository.outcome(
    document,
    recordResponseEvent(repository, invoice, RESPONSE_EVENT.VIEWED, response, response.authorId),
  );
}

/** Serialize GM writes with reminders and recovery. Preview and refresh never enter the queue. */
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
