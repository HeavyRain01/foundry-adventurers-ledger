import { RICH_DESCRIPTION } from "../core/description.js";
import { acceptsResponse } from "./invoice-core.js";

export function statusEvents(invoice) {
  return invoice.history?.version === 1 ? invoice.history.events : [];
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
  return { ...invoice, history: { version: 1, events: [...events, event] } };
}

export function hasStatusEvent(invoice, type, responseId) {
  return statusEvents(invoice).some(
    (event) => event.type === type && (responseId === undefined || event.responseId === responseId),
  );
}

export function canRemind(invoice) {
  return acceptsResponse(invoice) || invoice?.status === "denied";
}

export function reminderReference(invoice, basis) {
  const events = statusEvents(invoice);
  if (basis === "issue") return events.find((event) => event.type === "created");
  if (basis === "latest") return events.findLast((event) => event.type !== "reminder");
  return undefined;
}

export function reminderDetails(invoice, { description, descriptionFormat, basis, reminderId }) {
  const text = typeof description === "string" ? description.trim() : "";
  const reference = reminderReference(invoice, basis);
  const rich = descriptionFormat === RICH_DESCRIPTION;
  if (!reminderId || text.length > (rich ? 8000 : 500) || (basis && !reference)) return null;
  return {
    reminderId,
    description: text,
    ...(rich && text && { descriptionFormat }),
    ...(reference && {
      reference: { type: reference.type, timestamp: reference.timestamp, status: reference.status },
    }),
  };
}
