import { responseComment } from "./invoice-core.js";
import { appendStatusEvent, FULFILLMENT_EVENT, hasStatusEvent } from "./status-history-core.js";

const outcomeEvents = {
  denied: "declined",
  partial: FULFILLMENT_EVENT.PARTIAL,
  paid: FULFILLMENT_EVENT.FULL,
  ineligible: "responseIneligible",
  insufficient: "paymentRejected",
  invalidContribution: "paymentRejected",
  invalidCurrency: "paymentRejected",
  invalidReward: "paymentRejected",
};

export function recordResponseEvent(repository, invoice, type, response, userId, details = {}) {
  return appendStatusEvent(invoice, type, {
    timestamp: Date.now(),
    userId,
    responseId: response.messageId,
    gameTime: repository.captureGameTime?.(),
    ...details,
  });
}

export function responseFinisher(repository, document, invoice, response) {
  return (status, fields, recovered = false) => {
    let next = { ...invoice, ...fields, status, responseId: response.messageId };

    if (recovered)
      next = recordResponseEvent(
        repository,
        next,
        "paymentRecovered",
        response,
        repository.currentUserId?.(),
      );

    const type = outcomeEvents[status];
    const comment = responseComment(response);

    if (type)
      next = recordResponseEvent(repository, next, type, response, response.authorId, {
        status,
        ...(["paid", "partial"].includes(status) &&
          repository.worldSeconds && { worldSeconds: repository.worldSeconds() }),
        ...(comment && { comment }),
      });

    return repository.outcome(document, next);
  };
}

export function needsPaymentReview(invoice, response) {
  return (
    invoice?.status === "processing" &&
    invoice.responseId === response.messageId &&
    !hasStatusEvent(invoice, "paymentReview", response.messageId)
  );
}

export async function recordPaymentReview(repository, response) {
  if (!repository.isAuthority()) return;

  const document = await repository.freshDocument(response.invoiceId);
  const invoice = await repository.read(document);

  if (!repository.isAuthority() || !needsPaymentReview(invoice, response)) return;

  const next = recordResponseEvent(
    repository,
    invoice,
    "paymentReview",
    response,
    repository.currentUserId?.(),
  );

  return repository.outcome(document, next);
}
