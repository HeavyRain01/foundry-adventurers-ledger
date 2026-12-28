export const CREATED_EVENT = "created";

export const STATUS_HISTORY_VERSION = 1;

export const FULFILLMENT_EVENT = Object.freeze({
  FULL: "fulfilled",
  PARTIAL: "partiallyFulfilled",
});

export const RESPONSE_EVENT = Object.freeze({
  VIEWED: "viewed",
  DECLINED: "declined",
  REVIEW: "paymentReview",
  RECOVERED: "paymentRecovered",
  INELIGIBLE: "responseIneligible",
  REJECTED: "paymentRejected",
});

export function statusEvents(invoice) {
  return invoice.history?.version === STATUS_HISTORY_VERSION ? invoice.history.events : [];
}

export function appendStatusEvent(invoice, type, { timestamp, userId, gameTime, ...details }) {
  const events = statusEvents(invoice);
  const event = {
    type,
    timestamp: Math.max(timestamp, events.at(-1)?.timestamp ?? 0),
    userId,
    actorId: invoice.snapshot.actorId,
    ...(gameTime && { gameTime }),
    ...details,
  };

  return { ...invoice, history: { version: STATUS_HISTORY_VERSION, events: [...events, event] } };
}

export function hasStatusEvent(invoice, type, responseId) {
  return statusEvents(invoice).some(
    (event) => event.type === type && (responseId === undefined || event.responseId === responseId),
  );
}
