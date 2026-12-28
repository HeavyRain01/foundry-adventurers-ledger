import { RICH_DESCRIPTION } from "../core/description.js";
import { reminderMessage } from "./reminder-format-core.js";
import { acceptsResponse } from "./invoice-core.js";

export const CREATED_EVENT = "created";

export const STATUS_HISTORY_VERSION = 1;

export const FULFILLMENT_EVENT = Object.freeze({
  FULL: "fulfilled",
  PARTIAL: "partiallyFulfilled",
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

export function canRemind(invoice) {
  return acceptsResponse(invoice) || invoice?.status === "denied";
}

function reminderReference(invoice, basis) {
  const events = statusEvents(invoice);

  if (basis === "issue") return events.find((event) => event.type === CREATED_EVENT);
  if (basis === "latest") return events.findLast((event) => event.type !== "reminder");

  return undefined;
}

export function reminderDetails(invoice, options, clock) {
  const { description, descriptionFormat, basis, reminderId, selections } = options;
  const times = selections && selectedTimes(invoice, selections, clock);

  if (selections !== undefined && (!times || basis)) return null;

  const draft = typeof description === "string" ? description.trim() : "";
  const text =
    selections && draft.includes("{{")
      ? reminderMessage(draft, descriptionFormat, reminderTimes(invoice, clock), options.locale)
      : draft;

  if (text === null) return null;

  const reference = reminderReference(invoice, basis);
  const rich = descriptionFormat === RICH_DESCRIPTION;

  if (!reminderId || text.length > (rich ? 8000 : 500) || (basis && !reference)) return null;

  return {
    reminderId,
    ...(times && { times }),
    description: text,
    ...(rich && text && { descriptionFormat }),
    ...(reference && {
      reference: {
        type: reference.type,
        timestamp: reference.timestamp,
        status: reference.status,
        ...(reference.gameTime && { gameTime: reference.gameTime }),
      },
    }),
  };
}

export function elapsedGameSeconds(event) {
  const start = event.reference?.gameTime;
  const end = event.gameTime;

  if (
    start?.version !== 1 ||
    end?.version !== 1 ||
    start.providerId !== end.providerId ||
    start.calendarId !== end.calendarId ||
    !Number.isFinite(start.worldSeconds) ||
    !Number.isFinite(end.worldSeconds)
  )
    return;
  if (end.worldSeconds >= start.worldSeconds) return end.worldSeconds - start.worldSeconds;
}

export function reminderTimes(invoice, clock) {
  const issue = reminderReference(invoice, "issue");
  const latest = reminderReference(invoice, "latest");

  return {
    ...referenceTimes("issue", issue, clock),
    ...referenceTimes("latest", latest === issue ? undefined : latest, clock),
  };
}

function referenceTimes(key, reference, clock) {
  if (!Number.isFinite(reference?.timestamp)) return {};

  const date = reference.gameTime?.version === STATUS_HISTORY_VERSION && reference.gameTime.display;
  const seconds = elapsedGameSeconds({ ...clock, reference });

  return {
    [key + "Real"]: reference.timestamp,
    ...(date && { [key + "Game"]: date }),
    [key + "ElapsedReal"]: Math.max(0, clock.timestamp - reference.timestamp),
    ...(seconds !== undefined && { [key + "ElapsedGame"]: seconds * 1000 }),
  };
}

function selectedTimes(invoice, selections, clock) {
  if (!Array.isArray(selections) || !Number.isFinite(clock?.timestamp)) return null;

  const values = reminderTimes(invoice, clock);

  if (selections.some((key) => typeof key !== "string" || !Object.hasOwn(values, key))) return null;

  return Object.fromEntries(selections.map((key) => [key, values[key]]));
}
