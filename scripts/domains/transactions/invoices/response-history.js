import { INVOICE_STATUS } from "./invoice-options-core.js";
import { responseComment } from "./invoice-core.js";
import {
  RESPONSE_EVENT,
  appendStatusEvent,
  FULFILLMENT_EVENT,
  hasStatusEvent,
} from "./status-history-core.js";

const OUTCOME_EVENTS = Object.freeze({
  [INVOICE_STATUS.DENIED]: RESPONSE_EVENT.DECLINED,
  [INVOICE_STATUS.PARTIAL]: FULFILLMENT_EVENT.PARTIAL,
  [INVOICE_STATUS.PAID]: FULFILLMENT_EVENT.FULL,
  [INVOICE_STATUS.INELIGIBLE]: RESPONSE_EVENT.INELIGIBLE,
  [INVOICE_STATUS.INSUFFICIENT]: RESPONSE_EVENT.REJECTED,
  [INVOICE_STATUS.INVALID_CONTRIBUTION]: RESPONSE_EVENT.REJECTED,
  [INVOICE_STATUS.INVALID_CURRENCY]: RESPONSE_EVENT.REJECTED,
  [INVOICE_STATUS.INVALID_REWARD]: RESPONSE_EVENT.REJECTED,
});

export function recordResponseEvent(repository, invoice, type, response, userId, details = {}) {
  return appendStatusEvent(invoice, type, {
    timestamp: repository.now(),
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
        RESPONSE_EVENT.RECOVERED,
        response,
        repository.currentUserId?.(),
      );

    const type = OUTCOME_EVENTS[status];
    const comment = responseComment(response);

    if (type)
      next = recordResponseEvent(repository, next, type, response, response.authorId, {
        status,
        ...([INVOICE_STATUS.PAID, INVOICE_STATUS.PARTIAL].includes(status) &&
          repository.worldSeconds && { worldSeconds: repository.worldSeconds() }),
        ...(comment && { comment }),
      });

    return repository.outcome(document, next);
  };
}

export function needsPaymentReview(invoice, response) {
  return (
    invoice?.status === INVOICE_STATUS.PROCESSING &&
    invoice.responseId === response.messageId &&
    !hasStatusEvent(invoice, RESPONSE_EVENT.REVIEW, response.messageId)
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
    RESPONSE_EVENT.REVIEW,
    response,
    repository.currentUserId?.(),
  );

  return repository.outcome(document, next);
}
