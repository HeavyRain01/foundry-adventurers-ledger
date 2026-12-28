import { RICH_DESCRIPTION, descriptionLimit } from "../../core/description.js";
import { acceptsResponse } from "../transactions/invoices/invoice-core.js";
import {
  CREATED_EVENT,
  STATUS_HISTORY_VERSION,
  statusEvents,
} from "../transactions/invoices/status-history-core.js";
import { REMINDER_EVENT } from "./notification-options-core.js";
import { reminderMessage, REMINDER_CLOCK, REMINDER_TIME } from "./reminder-format-core.js";

export function outstanding(invoice) {
  return invoice?.status === "pending" || invoice?.status === "partial";
}

export function reminderEvents(invoice) {
  return statusEvents(invoice).filter((event) => event.type === REMINDER_EVENT);
}

export function canRemind(invoice) {
  return acceptsResponse(invoice) || invoice?.status === "denied";
}

function reminderReference(invoice, basis) {
  const events = statusEvents(invoice);

  if (basis === REMINDER_TIME.ISSUE) return events.find((event) => event.type === CREATED_EVENT);
  if (basis === REMINDER_TIME.LATEST)
    return events.findLast((event) => event.type !== REMINDER_EVENT);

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

  if (!reminderId || text.length > descriptionLimit(descriptionFormat) || (basis && !reference))
    return null;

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
  const issue = reminderReference(invoice, REMINDER_TIME.ISSUE);
  const latest = reminderReference(invoice, REMINDER_TIME.LATEST);

  return {
    ...referenceTimes(REMINDER_TIME.ISSUE, REMINDER_TIME.SINCE_ISSUE, issue, clock),
    ...referenceTimes(
      REMINDER_TIME.LATEST,
      REMINDER_TIME.SINCE_LATEST,
      latest === issue ? undefined : latest,
      clock,
    ),
  };
}

function referenceTimes(key, elapsed, reference, clock) {
  if (!Number.isFinite(reference?.timestamp)) return {};

  const date = reference.gameTime?.version === STATUS_HISTORY_VERSION && reference.gameTime.display;
  const seconds = elapsedGameSeconds({ ...clock, reference });

  return {
    [key + REMINDER_CLOCK.REAL]: reference.timestamp,
    ...(date && { [key + REMINDER_CLOCK.GAME]: date }),
    [elapsed + REMINDER_CLOCK.REAL]: Math.max(0, clock.timestamp - reference.timestamp),
    ...(seconds !== undefined && { [elapsed + REMINDER_CLOCK.GAME]: seconds * 1000 }),
  };
}

function selectedTimes(invoice, selections, clock) {
  if (!Array.isArray(selections) || !Number.isFinite(clock?.timestamp)) return null;

  const values = reminderTimes(invoice, clock);

  if (selections.some((key) => typeof key !== "string" || !Object.hasOwn(values, key))) return null;

  return Object.fromEntries(selections.map((key) => [key, values[key]]));
}
